// ST-specific bits for ui/bookmarks.js (v0.4.2). The only place besides adapter.js that knows ST's URLs.

/** ST's tiny round-avatar thumbnail for a character's avatar file name ('' when there is none). */
export const thumbUrl = (avatarFile) => (avatarFile ? `/thumbnail?type=avatar&file=${encodeURIComponent(avatarFile)}` : '');
