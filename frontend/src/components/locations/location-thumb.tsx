import { locationPhotoUrl } from 'shared/src/items/constants'

/** Decorative: the location's name stands beside it. */
export function LocationThumb(props: { photoId: string }) {
	return (
		<img
			class="location-thumb"
			src={locationPhotoUrl(props.photoId, 'thumb')}
			alt=""
			loading="lazy"
			decoding="async"
		/>
	)
}
