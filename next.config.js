/** @type {import('next').NextConfig} */
const nextConfig = {
  basePath: '/app',
  reactStrictMode: true,
  async redirects() {
    return [
      {
        source: '/',
        destination: '/runs',
        permanent: false,
      },
      // Sign-in uses addresses without the /app prefix: /api/auth/* for its requests and for
      // Google's return address, /login for errors. On thepathflow.online the front site
      // forwards both to /app. These do the same when the app runs on its own, as in local dev.
      {
        source: '/api/auth/:path*',
        destination: '/app/api/auth/:path*',
        basePath: false,
        permanent: false,
      },
      {
        source: '/login',
        destination: '/app/login',
        basePath: false,
        permanent: false,
      },
    ];
  },
};

module.exports = nextConfig;
