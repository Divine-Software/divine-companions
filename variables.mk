SUB_PACKAGES	= $(shell awk '/^ *-/ { print $$2 }' pnpm-workspace.yaml)
NODE_MODULES	= node_modules/.modules.yaml $(foreach package,$(SUB_PACKAGES),$(package)/node_modules)
NODE_TEST_OPTS	= \
	--enable-source-maps --test --experimental-test-coverage --test-timeout=5000 \
	--test-reporter=spec --test-reporter-destination=stdout \
	--test-reporter=lcov --test-reporter-destination=coverage/lcov.info
