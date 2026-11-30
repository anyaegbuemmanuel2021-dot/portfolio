import { HttpError } from '../lib/validate.js';

export function validateTikTokPublishOptions(creator, body = {}) {
  if (creator?.can_post === false) {
    throw new HttpError(409, 'This TikTok creator cannot publish right now. Please try again later.');
  }
  const privacyOptions = Array.isArray(creator?.privacy_level_options) ? creator.privacy_level_options : [];
  if (!privacyOptions.includes(body.privacy_level)) {
    throw new HttpError(422, 'Choose one of the TikTok privacy options available to the connected creator.');
  }
  if ((body.brand_organic === true || body.brand_content === true) && body.commercial_disclosure !== true) {
    throw new HttpError(422, 'Enable the commercial content disclosure setting before choosing a disclosure.');
  }
  if (body.commercial_disclosure === true && body.brand_organic !== true && body.brand_content !== true) {
    throw new HttpError(422, 'You need to indicate if your content promotes yourself, a third party, or both.');
  }
  if (body.brand_content === true && !['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS'].includes(body.privacy_level)) {
    throw new HttpError(422, 'Branded content visibility must be set to Everyone or Friends.');
  }
  if (body.media_type === 'video') {
    const maxDuration = Number(creator?.max_video_post_duration_sec || 0);
    const videoDuration = Number(body.video_duration_sec || 0);
    if (!maxDuration || !videoDuration || videoDuration > maxDuration) {
      throw new HttpError(422, 'Enter a video duration within TikTok’s ' + (maxDuration || 'creator-specific') + ' second limit.');
    }
  }
  return true;
}
