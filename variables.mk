SUB_PACKAGES	= $(shell pnpm config get --json packages | awk 'match($$0, /"([^"]*)"/) { print substr($$0, RSTART+1, RLENGTH-2) }')
NODE_MODULES	= node_modules/.modules.yaml $(foreach package,$(SUB_PACKAGES),$(package)/node_modules)
NODE_TEST_OPTS	= \
	--enable-source-maps --test --experimental-test-coverage --test-timeout=5000 \
	--test-reporter=spec --test-reporter-destination=stdout \
	--test-reporter=lcov --test-reporter-destination=coverage/lcov.info
DOCS_ENTRY	= $(patsubst build/%.d.ts,%.ts,$(shell node -p "require('./package.json').types"))
