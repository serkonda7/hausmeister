/** The website of a link: "archiv.example.org". */
export const siteName = (url: string) =>
	URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, '') || url : url
