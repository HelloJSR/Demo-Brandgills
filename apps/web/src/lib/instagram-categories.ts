import type { SearchSelectOption } from "@/components/ui/SearchSelect";

// Profile categories as Instagram offers them on a creator / business account
// (Edit profile → Category), grouped so the long list is easy to scan. The
// label is what gets saved on the profile.

const CREATOR_GROUPS: [string, string[]][] = [
  ["Popular", ["Digital creator", "Video creator", "Blogger", "Personal blog", "Public figure", "Artist", "Musician/band", "Photographer", "Gamer", "Entrepreneur"]],
  ["Creators & media", ["Gaming video creator", "Podcast", "Writer", "Author", "Editor", "Journalist", "News personality", "Media/news company", "Motivational speaker", "Just for fun"]],
  ["Arts & entertainment", ["Art", "Musician", "Band", "Dancer", "Actor", "Comedian", "Entertainer", "Film director", "Producer", "Videographer", "Graphic designer", "Designer", "Movie", "TV show", "Book"]],
  ["Fashion & beauty", ["Fashion model", "Model", "Fashion designer", "Makeup artist", "Hair stylist", "Beauty, cosmetic & personal care", "Health/beauty", "Clothing (brand)", "Jewelry/watches", "Shopping & retail"]],
  ["Health & fitness", ["Fitness trainer", "Fitness model", "Athlete", "Sports", "Coach", "Nutritionist", "Gym/physical fitness center", "Medical & health", "Doctor", "Mental health service", "Sports & recreation"]],
  ["Food & drink", ["Chef", "Kitchen/cooking", "Food & beverage", "Restaurant", "Bakery", "Cafe"]],
  ["Lifestyle & travel", ["Travel & transportation", "Travel agency", "Home decor", "Interior design studio", "Pet", "Pet service", "Wedding planning service", "Event planner", "Automotive"]],
  ["Education & business", ["Education", "Teacher", "Scientist", "Science, technology & engineering", "Software", "App page", "Financial service", "Real estate agent", "Lawyer & law firm", "Marketing agency", "Consulting agency", "Product/service", "Nonprofit organization", "Religious organization"]],
  ["Other", ["Other"]],
];

export const CREATOR_CATEGORY_OPTIONS: SearchSelectOption[] = CREATOR_GROUPS.flatMap(([group, labels]) => labels.map((label) => ({ value: label, label, group })));
