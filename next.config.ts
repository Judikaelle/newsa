import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Newsa est une app locale mono-utilisateur : pas de télémétrie d'images distantes.
  images: { unoptimized: true },
  // Dossier de build séparé pour une copie de développement (revue sans toucher l'app en service).
  ...(process.env.NEWSA_DIST_DIR ? { distDir: process.env.NEWSA_DIST_DIR } : {}),
};

export default nextConfig;
