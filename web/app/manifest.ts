import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Fitness", short_name: "Fitness", start_url: "/", display: "standalone",
    background_color: "#0b0c0f", theme_color: "#0b0c0f",
    icons: [{ src: "/apple-icon", sizes: "180x180", type: "image/png" }],
  };
}
