import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ValidCheck", short_name: "ValidCheck", start_url: "/dashboard", display: "standalone",
    background_color: "#f3f5f8", theme_color: "#ffffff",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
