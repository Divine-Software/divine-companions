include ../variables.mk

all:		build

prepare:
	$(MAKE) -C .. $@

build:		prepare
	pnpm exec tsc --build

test:		build
	mkdir -p coverage
	pnpm exec node $(NODE_TEST_OPTS) 'build/test/**/*.test.js'

test-browser:	build
	pnpm exec node ../test-browser.mjs 'build/test/**/*.test.js'

docs:		build
	pnpm exec typedoc --options ../typedoc.json --tsconfig tsconfig.json --out docs $(DOCS_ENTRY)

clean:
	rm -rf build coverage

distclean:	clean
	rm -rf node_modules

.PHONY:		all prepare build test test-browser docs clean distclean
