// Shared by Hero.astro and HeroPreload.astro: the preload is only reused when both use the same sizes.
// Phones crop the 16:9 aerial to a portrait slice, so they need the image at about 2x the screen height.
export const HERO_SIZES = '(max-width: 699px) 200vh, 100vw';
