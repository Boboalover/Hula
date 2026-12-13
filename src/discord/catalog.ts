import { tagNames } from "../integrations/providers.js";
const base =
  "Iron Gold Diamond Emerald Sapphire Ruby Crystal Opal Amethyst".split(" ");
export const names = [
  "Stone",
  ...base,
  "Rainbow",
  ...base.map((s) => s + " Prime"),
  ..."Mirror Light Dawn Dusk Air Wind Nebula Thunder Earth Water Fire Sunrise Eclipse Gamma Majestic Andesine Marine Element Galaxy Atomic Sunset Time Winter Obsidian Spring Ice Summer Spinel Autumn Mystic Eternal".split(
    " ",
  ),
];
export const minimums = [0, 1, 3, 5, 7, 10, 15, 30];
export const reputation: Record<string, string> = {
  tagged: "Tagged",
  ...Object.fromEntries(
    Object.entries(tagNames).map(([k, v]) => ["tag:" + k, v]),
  ),
};
export const reference = {
  prestiges: Object.fromEntries(names.map((s, i) => ["stars:" + i * 100, s])),
  fkdr: Object.fromEntries(
    minimums.map((n, i) => [
      "fkdr:" + n,
      n + (minimums[i + 1] ? "-" + minimums[i + 1] : "+") + " FKDR",
    ]),
  ),
  reputation,
};
