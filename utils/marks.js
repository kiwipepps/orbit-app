// utils/marks.js
// Helpers for the numeric mark columns on events (added 2026-12-18):
//   mark_sort       - sort ascending = best (seconds for times, negative metres/points
//                     for jumps, throws and combined events), null when there is no mark
//   mark_hand_timed - true for hand-timed marks ("10.1h"), which don't compare with
//                     electronic times
// The text in result.mark is still what gets displayed.

const sortValue = (e) => (e?.mark_sort == null ? null : Number(e.mark_sort));

const isBetter = (candidate, current) => {
    if (!current) return true;
    return sortValue(candidate) < sortValue(current);
};

// Personal best and season best per event for one athlete.
// - Combined-event legs (parent_event_id set) are left out; the combined total counts.
// - An electronic mark always beats a hand-timed one; a hand time is only shown when
//   the athlete has no electronic mark for that event (or that season).
// - Season = the current calendar year.
// Returns [{ discipline, count, pb, sb }] with the most-contested events first;
// pb / sb are the event rows themselves (or null).
export const computeBests = (events, year = new Date().getFullYear()) => {
    const groups = {};
    (events || []).forEach((e) => {
        const discipline = e?.result?.discipline_clean;
        if (!discipline || e.parent_event_id || sortValue(e) == null) return;
        const g = groups[discipline] || (groups[discipline] = {
            discipline, count: 0, pb: null, sb: null, pbHand: null, sbHand: null,
        });
        g.count += 1;
        const thisSeason = new Date(e.start_time).getFullYear() === year;
        if (e.mark_hand_timed) {
            if (isBetter(e, g.pbHand)) g.pbHand = e;
            if (thisSeason && isBetter(e, g.sbHand)) g.sbHand = e;
        } else {
            if (isBetter(e, g.pb)) g.pb = e;
            if (thisSeason && isBetter(e, g.sb)) g.sb = e;
        }
    });
    return Object.values(groups)
        .map((g) => ({
            discipline: g.discipline,
            count: g.count,
            pb: g.pb || g.pbHand,
            sb: g.sb || g.sbHand,
        }))
        .sort((a, b) => b.count - a.count || a.discipline.localeCompare(b.discipline));
};

// Order for one race/event's results: by place, then (for anyone without a place)
// by mark, then DNF/DNS/DQ etc. last.
export const compareResults = (getPlace) => (a, b) => {
    const placeDiff = getPlace(a.result) - getPlace(b.result);
    if (placeDiff !== 0) return placeDiff;
    const ma = sortValue(a);
    const mb = sortValue(b);
    if (ma == null && mb == null) return 0;
    if (ma == null) return 1;
    if (mb == null) return -1;
    return ma - mb;
};

export const formatShortDate = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};
