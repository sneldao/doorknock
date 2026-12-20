import { PhotonComponent } from "@photon-ai/convex";
import { components, internal } from "./_generated/api";

export const photon: PhotonComponent = new PhotonComponent(components.photon, {
  onTurn: internal.photonAgent.respond,
  pacingMs: 500,
});
