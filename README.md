# The Divine Companions Monorepo

This is a collection of various companion modules for the Divine ecosystem, organized in a monorepo for convenience and
documentation purposes. The currently included modules are:

* [@divine/judgement]:          The Divine Judgement: Enforce TypeScript types at runtime. ([API](judgement/docs))
* [@divine/judgement-cli]:      The Divine Judgement: Schema/Code generator CLI. ([API](judgement-cli/docs))
* [@divine/localization]:       The Divine Localization Library. ([API](localization/docs))
* [@divine/synchronization]:    The Divine Synchronization Library. ([API](synchronization/docs))
* [@divine/sysconsole]:         The Divine Syslog Console. ([API](sysconsole/docs))

Candidates for migration to this monorepo in the future:

* [@divine/amd-loader]:         A no-magic, no-nonsense, static and synchronous AMD loader.

All web-related Divine modules are part of the [Divine Web Service Framework], which has a [monorepo][@divine/wsf] of
its own.

[@divine/judgement]:            judgement
[@divine/judgement-cli]:        judgement-cli
[@divine/localization]:         localization
[@divine/synchronization]:      synchronization
[@divine/sysconsole]:           sysconsole
[@divine/amd-loader]:           https://github.com/Divine-Software/divine-amd-loader
[@divine/wsf]:                  https://github.com/Divine-Software/WSF
[Divine Web Service Framework]: https://divine-software.github.io/WSF/
