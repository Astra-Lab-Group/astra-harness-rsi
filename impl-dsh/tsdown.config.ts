import { clientBundle } from '../../client/tsdown.client.ts'

// `hostPhase: true` splits the two faces: the host phase emits the node half, the
// client phase emits only client bundles. Without it the client phase also emits
// the node face, so the generated `typert.remote-client.js` — which the client
// module table has to serve — is addressed by the node build instead.
export default clientBundle(import.meta.dirname, ['lib/types/index.js', 'lib/types/plugin.js'], { hostPhase: true })
