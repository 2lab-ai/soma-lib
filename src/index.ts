/**
 * soma-lib — shared hexagonal core for soma and soma-work.
 *
 * Layering (see README.md):
 *   src/domain/*   pure domain logic — no I/O, no framework imports
 *   src/ports/*    interfaces the domain needs from the outside world
 *   src/adapters/* shared implementations of ports, and helpers that need timers or Node built-ins
 *
 * Everything is re-exported flat from the package root; subpath exports get
 * added when the surface grows enough to collide.
 */
export * from './domain/command-safety';
export * from './domain/cron-expression';
export * from './domain/model-catalog';
export * from './domain/model-effort';
export * from './domain/session-identity';
export * from './domain/session-state';
export * from './ports/cron-scheduling';
export * from './adapters/display-lane';
export * from './adapters/lane-scheduler';
export * from './adapters/minute-cron-job';
export * from './adapters/on-demand-worker';
