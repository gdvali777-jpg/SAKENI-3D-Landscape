#!/usr/bin/env node
/*
 * Sakeni inventory refresh is disabled.
 *
 * There is no live catalog connection in this repository, and no section id.
 * Apartment data changes arrive later as [DATA] pull requests.
 * This file is a manual-only no-op so an old command cannot write apartments.json.
 */
console.log('Sakeni inventory refresh is disabled. There is no live catalog connection. Data updates arrive as [DATA] pull requests.');
process.exit(0);
