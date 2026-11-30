# Thin wrappers, same convention as the harness repo: the underlying tools stay the source of truth.
.DEFAULT_GOAL := help
.PHONY: help check privacy docs

help:
	@echo "make privacy       reject fleet-private facts before publishing (L3 sanitisation)"
	@echo "make docs          build the documentation site with mkdocs"
	@echo "make check         run every local check"

privacy:
	@bash scripts/check-privacy.sh

docs:
	@mkdocs build

check: privacy
	@echo "all checks passed"
