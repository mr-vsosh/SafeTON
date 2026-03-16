export const ROUTES = {
  HOME: '/',
  RECEIVE: '/receive',
  SEND: '/send',
  RESET: '/reset',
  SETUP: '/setup',
} as const;

export type Route = typeof ROUTES[keyof typeof ROUTES];


