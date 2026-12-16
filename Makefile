include variables.mk

help:
	@awk -F ':.*## ' '/^[^\t]+:.*## / { printf "\033[1m%-16s\033[0m %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

all:		build								## Build all packages (alias for build)

prepare:	$(NODE_MODULES)							## Build and install all dependencies

$(NODE_MODULES):package.json */package.json pnpm-lock.yaml pnpm-workspace.yaml
	pnpm install --frozen-lockfile
	touch $(NODE_MODULES)

build::		prepare								## Build all packages
	pnpm exec tsc --build --verbose

lint:		prepare								## Lint all sources with eslint
	-pnpm exec eslint '*/src/**/*.ts'

test::	build lint								## Build and run all tests
	mkdir -p coverage
	pnpm exec node $(NODE_TEST_OPTS) '*/build/test/**/*.test.js'

test-browser::	build								## Build and run browser tests in Chromium
	pnpm exec node test-browser.mjs --exclude '**/fiber.test.js' '{localization,synchronization}/build/test/**/*.test.js'
	pnpm exec node test-browser.mjs --preload zone.js 'synchronization/build/test/fiber.test.js'

docs:		build								## Build API documentation for all packages
	@for package in $(SUB_PACKAGES); do echo "► $${package} ► $@"; $(MAKE) -C $${package} $@ || exit; done

clean::										## Clean all build artifacts (but not dependencies)
	rm -rf coverage

distclean::									## Like clean, but also remove all dependencies
	rm -rf node_modules

commit:		prepare								## Commit a change and create a change-log entry for it
	pnpm exec changeset

release:	docs pristine prepare						## Bump all package versions and generate change-log.
	pnpm exec changeset version

publish:	docs pristine clean build test					## Publish all new packages to NPM
	pnpm publish -r --access public
	GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=tag.gpgSign GIT_CONFIG_VALUE_0=true pnpm exec changeset git-tag

pristine:
	@[[ -z "$$(git status --porcelain)" ]] || (git status; false)

clean distclean::
	@for package in $(SUB_PACKAGES); do echo "► $${package} ► $@"; $(MAKE) -C $${package} $@; done

.PHONY:		all prepare build lint test test-browser docs clean distclean commit release publish pristine
