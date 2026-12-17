import type { CreativeRecipe } from "@/types/chat";

export const BUILT_IN_RECIPES: CreativeRecipe[] = [
  {
    id: "recipe-product-studio",
    title: "Product Studio Shot",
    category: "Image",
    description: "Editorial macro studio photography with dramatic lighting.",
    prompt:
      "Generate a minimalist editorial product photo of a matte black espresso cup on a travertine stone pedestal, warm morning sunlight casting crisp shadows, 85mm lens, shallow depth of field.",
    builtIn: true,
  },
  {
    id: "recipe-cinematic-broll",
    title: "Cinematic B-Roll",
    category: "Video",
    description: "Short 5-second atmospheric video clip ready for social or hero sections.",
    prompt:
      "Create a short cinematic video of rain droplets falling in slow motion onto a neon-lit Tokyo street puddle at night, subtle camera push-in, moody cyan and amber reflections.",
    builtIn: true,
  },
  {
    id: "recipe-style-relight",
    title: "Golden Hour Relight",
    category: "Edit",
    description: "Attach or reference an image to transform its lighting and atmosphere.",
    prompt:
      "Edit this image to shift the lighting to warm golden hour sunset, add soft volumetric sunbeams, and deepen the contrast while keeping the subject identical.",
    builtIn: true,
  },
  {
    id: "recipe-storyboard",
    title: "Animate Still Frame",
    category: "Video",
    description: "Bring any generated or uploaded image to life with subtle camera motion.",
    prompt:
      "Animate this image into a smooth 5-second video with a gentle cinematic dolly-in camera movement and subtle natural ambient motion.",
    builtIn: true,
  },
];
