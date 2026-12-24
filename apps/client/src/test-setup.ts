import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// Vitest runs without globals, so Testing Library cannot register its own cleanup.
afterEach(() => cleanup());

// jsdom has no canvas and prints an error for every call; null is what a browser without WebGL gives.
HTMLCanvasElement.prototype.getContext = () => null;
