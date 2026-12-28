/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    // Local /public images are optimised by default. Remote covers/media
    // (backend blog cover, admin media URLs) may come from any HTTPS host.
    remotePatterns: [{ protocol: "https", hostname: "**" }],
    formats: ["image/avif", "image/webp"],
  },
};
export default nextConfig;
