"""Check the release archive before installing or publishing it."""
import json
from pathlib import Path
import re
import sys
import tarfile

source = json.loads((Path(__file__).resolve().parents[1] / 'package.json').read_text())
with tarfile.open(sys.argv[1], 'r:gz') as archive:
    def contents(name: str) -> bytes:
        stream = archive.extractfile(name)
        if stream is None:
            sys.exit(f'Not a file: {name}')
        with stream:
            return stream.read()

    manifest = json.loads(contents('package/package.json'))
    for key in ('name', 'version', 'repository', 'dependencies', 'peerDependencies', 'exports', 'dsh'):
        if source[key] != manifest[key]:
            sys.exit(f'Packed {key} differs from the source')
    for group in ('dependencies', 'devDependencies', 'peerDependencies'):
        for name, version in manifest[group].items():
            if version.startswith(('link:', 'workspace:', 'file:')):
                sys.exit(f'Local dependency: {name}')
            if name.startswith('@deepseek-ai/dsh-') and version != '0.2.2-rc.3':
                sys.exit(f'Unexpected DSH version: {name}')
    paths = ['LICENSE', manifest['dsh']['bundle']['patch']]
    for entry in manifest['exports'].values():
        paths.extend(entry.values() if isinstance(entry, dict) else [entry])
    for path in paths:
        if '*' not in path and not archive.getmember('package/' + path.removeprefix('./')).size:
            sys.exit(f'Empty entry: {path}')
    for item in archive:
        if not item.isfile() or re.search(r'/(?:\.env(?:\..*)?|\.npmrc|.*\.(?:key|pem|p12))$', item.name):
            sys.exit(f'Unexpected archive member: {item.name}')
        if re.search(rb'/home/[^/]+/|/Users/[^/]+/|-----BEGIN [A-Z ]*PRIVATE KEY-----|npm_[a-zA-Z0-9]{36}', contents(item.name)):
            sys.exit(f'Private material in {item.name}')
    print(manifest['name'], manifest['version'], 'archive verified')
