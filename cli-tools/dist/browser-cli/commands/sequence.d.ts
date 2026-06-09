/**
 * Multi-action sequence command.
 */
import { Command } from 'commander';
import { type SequenceStep } from '../server/sequence.js';
export declare function parseSequenceInput(actionsJson: string | undefined, file?: string): SequenceStep[];
export declare function registerSequenceCommand(program: Command): void;
//# sourceMappingURL=sequence.d.ts.map