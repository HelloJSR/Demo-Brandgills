import { getNicheNames } from "@/lib/niches";
import { RegisterClient } from "./RegisterClient";

// Sign up. Creators pick their Primary Category from Admin → Niches.
export default async function RegisterPage() {
  return <RegisterClient niches={await getNicheNames()} />;
}
