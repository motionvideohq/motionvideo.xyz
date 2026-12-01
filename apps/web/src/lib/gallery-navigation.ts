import { useLocation } from "@tanstack/react-router";

import { ROUTES } from "@/constants/routes";
import { motionModelSlug } from "@/lib/motion-catalog";
import type { GalleryScope, GallerySearch } from "@/lib/motion-catalog";

export interface VideoGalleryContext {
  scope?: GalleryScope;
  search: GallerySearch;
}

declare module "@tanstack/react-router" {
  interface HistoryState {
    videoGallery?: VideoGalleryContext;
  }
}

// History state keeps the background collection out of the video's public URL.
export const useVideoGalleryContext = () =>
  useLocation({ select: (location) => location.state.videoGallery });

export const galleryDestination = (scope: GalleryScope | undefined) => {
  switch (scope?.kind) {
    case "category": {
      return {
        to: ROUTES.CATEGORY,
        params: { category: scope.category },
      };
    }
    case "color": {
      return { to: ROUTES.COLOR, params: { color: scope.color.slug } };
    }
    case "model": {
      return {
        to: ROUTES.MODEL,
        params: { model: motionModelSlug(scope.model) },
      };
    }
    case "type": {
      return { to: ROUTES.TYPE, params: { type: scope.type } };
    }
    case "creator": {
      return { to: ROUTES.CREATOR, params: { creator: scope.creator } };
    }
    default: {
      return { to: ROUTES.GALLERY };
    }
  }
};
