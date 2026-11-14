export function isImageFile(att?: {
	filename?: string;
	contentType?: string;
}): boolean {
	if (!att) return false;
	const ct = (att.contentType || "").toLowerCase();
	const fn = (att.filename || "").toLowerCase();
	if (ct.startsWith("image/")) return true;
	return /\.(gif|png|jpe?g|webp|svg|bmp|tiff?)$/i.test(fn);
}

export function formatFileSize(bytes?: number): string {
	if (!bytes || bytes <= 0) return "Doc";
	if (bytes < 1024 * 1024) {
		return `${(bytes / 1024).toFixed(1)} KB`;
	}
	return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const STATUS_OPTIONS = [
	"Open",
	"Incomplete",
	"Under review",
	"Verified",
	"Approved",
	"Offer Sent",
	"PO Received",
	"REGRET",
	"Closed",
];

export const getAttachmentUrl = (attId: string | number, isDownload = false) => {
	const dlParam = isDownload ? "?dl=1" : "";
	return `/api/rfq/attachments/${attId}${dlParam}`;
};

/**
 * Timeline entries arrive in two shapes: the structured `followups[]` array and,
 * for older records, a plain-text `followupRemarks` blob whose entries open with a
 * bracketed header. That header separates fields with " - " and must never contain a
 * hyphen inside a field: splitting on a bare "-" used to tear an ISO date apart, so
 * "[Call Log - 2026-11-12]" rendered the YEAR as the author and the MONTH as the
 * date (which JS reads as Nov 1, 2001).
 */
export const TIMELINE_FIELD_SEP = " - ";

const ISO_DATE_ONLY = /^\d{4}-\d{1,2}-\d{1,2}$/;
const NUMERIC_DATE = /^\d{1,2}[/.]\d{1,2}[/.]\d{2,4}$/;
// Headers may append a time to a written-out date, so allow that tail.
const TIME_TAIL = /(,\s*\d{1,2}:\d{2}(:\d{2})?\s*([AaPp][Mm])?)?/;
const MONTH_FIRST_DATE = new RegExp(
	`^\\d{1,2}\\s+[A-Za-z]{3,9}\\.?\\s+\\d{2,4}${TIME_TAIL.source}$`,
);
const YEAR_FIRST_DATE = new RegExp(
	`^[A-Za-z]{3,9}\\.?\\s+\\d{1,2},?\\s+\\d{2,4}${TIME_TAIL.source}$`,
);
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/;

/** True only for strings that genuinely mean a date - never a bare number like "11". */
export function looksLikeDate(value: string): boolean {
	const v = (value || "").trim();
	if (!v) return false;
	return (
		ISO_DATE_ONLY.test(v) ||
		NUMERIC_DATE.test(v) ||
		MONTH_FIRST_DATE.test(v) ||
		YEAR_FIRST_DATE.test(v) ||
		ISO_TIMESTAMP.test(v)
	);
}

/**
 * Reads a legacy header into its fields. Fields are separated only by " - ", and a
 * bare number is never accepted as a person, so a malformed older header degrades to
 * "no author" instead of inventing one.
 */
export function parseTimelineHeader(header: string): {
	type: string;
	author: string;
	date: string;
} {
	const parts = (header || "")
		.split(TIMELINE_FIELD_SEP)
		.map((p) => p.trim())
		.filter(Boolean);

	let type = "";
	let author = "";
	let date = "";
	for (const part of parts) {
		if (!type) {
			type = part;
			continue;
		}
		if (!date && looksLikeDate(part)) {
			date = part;
			continue;
		}
		if (!author && !/^\d+$/.test(part)) author = part;
	}
	return { type, author, date };
}

/** Reads a date-only value as a local day, so no timezone shift moves it a day off. */
const localDay = (iso: string): Date => {
	const [y, m, d] = iso.split("-").map(Number);
	return new Date(y, m - 1, d);
};

/** A hyphen-free date, so a header written today still parses years from now. */
export function formatTimelineDateForHeader(iso?: string): string {
	const v = (iso || "").trim();
	if (!v) return "";
	if (!ISO_DATE_ONLY.test(v)) return v.replace(/\s*[-/]\s*/g, " ");
	return localDay(v).toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		year: "numeric",
	});
}

/** Builds the header for a newly written timeline entry. */
export function buildTimelineHeader(
	type: string,
	author: string,
	date?: string,
): string {
	const fields = [
		(type || "").trim(),
		(author || "").trim(),
		formatTimelineDateForHeader(date),
	].filter(Boolean);
	return `[${fields.join(TIMELINE_FIELD_SEP)}]`;
}

/**
 * Renders an entry date. Anything that is not recognisably a date is shown exactly as
 * stored rather than handed to `new Date`, which happily turns "11" into a year 2001
 * timestamp.
 */
export function formatTimelineEntryDate(value?: string): string {
	const v = (value || "").trim();
	if (!v) return "N/A";
	if (!looksLikeDate(v)) return v;

	const opts: Intl.DateTimeFormatOptions = {
		month: "short",
		day: "numeric",
		year: "numeric",
	};
	if (ISO_DATE_ONLY.test(v)) {
		return localDay(v).toLocaleDateString("en-US", opts);
	}
	const parsed = new Date(v);
	if (isNaN(parsed.getTime())) return v;
	const withTime = ISO_TIMESTAMP.test(v) || /\d{1,2}:\d{2}/.test(v);
	return withTime
		? parsed.toLocaleString("en-US", { ...opts, hour: "2-digit", minute: "2-digit" })
		: parsed.toLocaleDateString("en-US", opts);
}
