import { expect } from '@std/expect';
import { test } from 'node:test';
import { Interpolated, translated, Translation, Translations } from '../src';

test('detects errors at compile time', () => {
    expect(() => {
        const b1 = {
            k1: 'v1',
        };

        const _l1: Translation<typeof b1> = {
            // @ts-expect-error: Object literal may only specify known properties
            l1: 't1',
        }

        const _l2: Translation<typeof b1> = {
            // @ts-expect-error: Type '() => string' is not assignable to type 'string'
            k1: () => `t1`,
        }

        const _l3: Translation<typeof b1> = {
            k1: 't1',
        }

        const _l4: Translations<typeof b1> = {
            // @ts-expect-error: Type 'string' has no properties in common with type '{ k1?: string | null; }'
            k1: 't1',
        }

        const _l5: Translations<typeof b1> = {
            // @ts-expect-error: Object literal may only specify known properties
            sv: { l1: 't1' },
        }

        const _l6: Translations<typeof b1> = {
            // @ts-expect-error: Type '() => string' is not assignable to type 'string'
            sv: { k1: () => 't1' },
        }

        const _l7: Translations<typeof b1> = {
            sv: { k1: 't1' },
        }

        // @ts-expect-error: No overload matches this call.
        translated(b1, { k1: ''}, 'sv');

        // @ts-expect-error: No overload matches this call.
        translated(b1, { lang: { l1: ''} }, 'sv');

        translated(b1, { lang: { k1: ''} }, 'sv');

        // @ts-expect-error: ... Property 'k1' is incompatible with index signature ...
        translated<Interpolated<string>>(b1, { lang: { k1: ''}, l2: { k2: ''} }, 'sv');

        // @ts-expect-error: ... Object literal may only specify known properties, and 'k2' does not exist in type ...
        translated<string, typeof b1>(b1, { lang: { k1: ''}, l2: { k2: ''} }, 'sv');

        // @ts-expect-error: ... Object literal may only specify known properties, and 'k2' does not exist in type ...
        translated<string, typeof b1>(b1, { k1: ''}, { k2: ''});

        translated(b1, { k1: null });

        // @ts-expect-error: Type 'undefined' is not assignable to type 'string | null'
        translated(b1, { k1: undefined });

        translated(b1, {});

        // @ts-expect-error: Type 'null' is not assignable to type 'string | BaseTranslation<string>'
        translated<string>(_l1);

        // @ts-expect-error: Type 'undefined' is not assignable to type 'string'
        translated(_l1).k1 satisfies string;

        translated(b1).k1 satisfies string;

        // @ts-expect-error: Type 'undefined' is not assignable to type 'string'
        translated.current(_l1).k1 satisfies string;

        translated.current(b1).k1 satisfies string;

        // @ts-expect-error: Type 'string' does not satisfy the constraint 'BaseTranslation<unknown>'
        translated.current<string>(b1);
    }).not.toThrow();

    expect(() => {
        const b2 = {
            i1: (x: number) => `v${x}`,
        }

        const _t1: Translation<typeof b2> = {
            // @ts-expect-error: Type 'number' is not assignable to type 'string'
            i1: (x: string) => `t${x}`,
        }

        const _t2: Translation<typeof b2> = {
            // @ts-expect-error: Target signature provides too few arguments. Expected 2 or more, but got 1.
            i1: (x: number, y: string) => `t${x}${y}`,
        }

        const _t3: Translation<typeof b2> = {
            // @ts-expect-error: Target signature provides too few arguments. Expected 2 or more, but got 1.
            //                   Parameter 'y' implicitly has an 'any' type
            i1: (x, y) => `t${x}${y}`,
        }

        const _t4: Translation<typeof b2> = {
            // @ts-expect-error: Type 'number' is not assignable to type 'string'
            i1: (x) => x,
        }

        const _t5: Translation<typeof b2> = {
            i1: (x) => `t${x}`,
        }
    }).not.toThrow();
});
