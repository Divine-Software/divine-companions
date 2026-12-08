import commitFunctions from '@changesets/cli/commit';

export const getAddMessage = (changeset) => changeset.summary;
export const getVersionMessage = commitFunctions.getVersionMessage;
