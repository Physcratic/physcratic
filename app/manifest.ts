import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE.name,
    short_name: "Physcratic",
    description: SITE.description,
    start_url: "/",
    // The first installs had /dashboard as their start page, and a browser knows an installed app by this id. It never changes.
    id: "/dashboard",
    display: "standalone",
    background_color: "#141416",
    theme_color: "#141416",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
