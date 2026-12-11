// A TypeDoc markdown theme that renders `@throws` tags as tables and leaves out sections that repeat the member
// signatures.
import { MarkdownTheme, MarkdownThemeContext } from 'typedoc-plugin-markdown';

class CompactThemeContext extends MarkdownThemeContext {
    constructor(...args) {
        super(...args);

        const { comment, signatureReturns } = this.partials;

        this.partials = {
            ...this.partials,

            // Render all `@throws` tags as one table, including the `{Type}` that the markdown theme ignores
            comment: (model, options = {}) => {
                const tags  = model?.blockTags ?? [];
                const first = tags.findIndex((tag) => tag.tag === '@throws');

                if (first === -1 || options.showTags === false || options.isTableColumn) {
                    return comment(model, options);
                }

                const withTags = (blockTags, opts) => {
                    const clone = model.clone();
                    clone.blockTags = blockTags;
                    return comment(clone, opts);
                };

                const throws = tags.filter((tag) => tag.tag === '@throws');
                const others = tags.filter((tag) => tag.tag !== '@throws');
                const before = others.filter((tag) => tags.indexOf(tag) < first);
                const after  = others.filter((tag) => tags.indexOf(tag) > first);
                const title  = options.headingLevel ? `${'#'.repeat(options.headingLevel)} Throws` : '**Throws**';
                const rows   = throws.map((tag) => [
                    tag.typeAnnotation ? `\`${tag.typeAnnotation.replace(/^\{(.*)\}$/s, '$1').trim()}\`` : '-',
                    this.helpers.getCommentParts(tag.content),
                ]);

                return [
                    withTags(before, options),
                    `${title}\n\n${table(['Type', 'Description'], rows)}`,
                    after.length ? withTags(after, { ...options, showSummary: false }) : '',
                ].filter((md) => md.trim()).join('\n\n');
            },

            // Only keep "Returns" if it describes the value or expands the type beyond the signature, and don't repeat
            // a type that the signature already shows
            signatureReturns: (model, options) => {
                const returns = model.comment?.getTag('@returns');

                if (model.type?.declaration || (model.type && this.helpers.hasUsefulTypeDetails(model.type))) {
                    return signatureReturns(model, options);
                } else if (returns) {
                    return `${'#'.repeat(options.headingLevel)} Returns\n\n${this.helpers.getCommentParts(returns.content)}`;
                } else {
                    return '';
                }
            },

            // Skip "Inherited from", "Overrides" and "Implementation of", which often point to internal types
            inheritance: () => '',
        };
    }
}

function table(headers, rows) {
    const cell = (text) => text.replace(/\s+/g, ' ').replace(/(?<!\\)\|/g, '\\|').trim();

    return [headers, headers.map(() => '------'), ...rows]
        .map((row) => `| ${row.map(cell).join(' | ')} |`)
        .join('\n');
}

class CompactTheme extends MarkdownTheme {
    getRenderContext(page) {
        return new CompactThemeContext(this, page, this.application.options);
    }
}

export function load(app) {
    app.renderer.defineTheme('compact', CompactTheme);
}
