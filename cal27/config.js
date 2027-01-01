// The planner's data lives in this private repo, never in this public one.
export const REPO = 'ritikshub/planner-data';

export const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);

// Trying things out on the laptop must not touch the real data.
export const FOLDER = LOCAL ? 'laptop-test/' : '';
