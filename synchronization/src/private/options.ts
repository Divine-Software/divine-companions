import type { WaitOptions } from '../condition';

export function waitOptions(options: number | WaitOptions | undefined): WaitOptions {
    return typeof options === 'object' && options !== null ? options : { timeout: options };
}
