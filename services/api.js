// services/api.js
import { supabase } from '../lib/supabase';

// --- AUTH ---
export const signIn = async (email, password) => {
    return await supabase.auth.signInWithPassword({ email, password });
};

export const signUp = async (email, password) => {
    return await supabase.auth.signUp({ email, password });
};

export const signOut = async () => {
    return await supabase.auth.signOut();
};

// --- CONSTANTS ---
// Patterns matched (case-insensitive) against events.result.discipline_clean.
// Names come from Sports/utils/event_names.py, e.g. "100m", "1,500m", "110mH (91.4cm)",
// "Shot Put (5kg)", "10km Road", "5,000m Walk". In ilike, "_" = any one character
// (used instead of the thousands comma) and "%" = anything.
const ATHLETICS_MAPPINGS = {
    'sprints': ['50m', '55m', '60m', '100m', '150m', '200m', '300m', '400m'],
    'middle_distance': ['600m', '800m', '1_000m', '1_500m', 'Mile', '2_000m', '3_000m'],
    'long_distance': ['5_000m', '10_000m', '2 Miles', '% Road', 'Road Running', 'Half Marathon', 'Marathon',
        'Cross Country', 'Mountain Running%', 'Trail Running', 'One Hour'],
    'hurdles': ['%mH', '%mH %', '%mSC', '%mSC %', 'Mile SC'],
    'jumps': ['High Jump', 'Long Jump', 'Triple Jump', 'Pole Vault'],
    'throws': ['Shot Put%', 'Discus Throw%', 'Hammer Throw%', 'Javelin Throw%', 'Weight Throw%'],
    'combined': ['Decathlon%', 'Heptathlon%', 'Pentathlon%'],
    'walks': ['%Walk%']
};

// Exact names above mean sprints no longer pick up hurdles, so no exclusions are needed.
const ATHLETICS_EXCLUSIONS = {};

// --- DATA FETCHING ---

// 1. Search Database
export const searchAthletes = async (query = '', category = 'all', nationality = null, page = 0, limit = 20) => {
    const from = page * limit;
    const to = from + limit - 1;

    // Use !inner to ensure we only get athletes who actually HAVE the matching event
    // Only the discipline name is needed for the list (not the whole result object).
    const joinType = category !== 'all' ? 'events!inner(disc:result->>discipline_clean)' : 'events(disc:result->>discipline_clean)';

    let dbQuery = supabase
        .from('entities')
        .select(`*, ${joinType}`)
        .range(from, to);

    // A. Text Search
    if (query.length > 0) dbQuery = dbQuery.ilike('name', `%${query}%`);

    // B. Nationality Filter
    if (nationality && nationality !== 'All') {
        dbQuery = dbQuery.ilike('nationality', nationality);
    }

    // C. Category Filter (Database Side - Inclusion Only)
    if (category !== 'all') {
        const mapping = ATHLETICS_MAPPINGS[category];
        if (mapping) {
            const conditions = mapping.map(pattern => `result->>discipline_clean.ilike.${pattern}`);
            dbQuery = dbQuery.or(conditions.join(','), { foreignTable: 'events' });
        } else {
            dbQuery = dbQuery.ilike('subcategory', category);
        }
    }

    // D. Sorting: most popular first - most followed, then best world rank, then name.
    // Search text and filters only narrow the list; the order is the same.
    // follower_count (kept up to date by a trigger on follows) and best_rank (from the
    // athlete's ranking_* details) are columns on entities, with a matching index.
    dbQuery = dbQuery
        .order('follower_count', { ascending: false })
        .order('best_rank', { ascending: true, nullsFirst: false })
        .order('name', { ascending: true });

    let { data, error } = await dbQuery;

    if (error) {
        console.error('Error searching athletes:', error);
        return [];
    }

    // E. Exclusion Filter (JavaScript)
    if (category !== 'all' && ATHLETICS_EXCLUSIONS[category] && data) {
        const exclusions = ATHLETICS_EXCLUSIONS[category];

        data = data.filter(athlete => {
            const validEvents = athlete.events.filter(e => {
                const str = JSON.stringify(e.result).toLowerCase();
                // Check if this specific event string contains any forbidden word
                const hasExcludedTerm = exclusions.some(term => str.includes(term.toLowerCase()));
                return !hasExcludedTerm;
            });
            return validEvents.length > 0;
        });
    }

    return data;
};

// 2. Fetch Follows
export const fetchFollowedAthletes = async (userId) => {
    const { data, error } = await supabase
        .from('follows')
        .select(`entity_id, entities (*)`)
        .eq('user_id', userId);

    if (error) {
        console.error('Error fetching followed athletes:', error);
        return [];
    }
    return data.map(item => item.entities).filter(Boolean);
};

// 3. Fetch Profile
export const fetchAthleteProfile = async (athleteId) => {
    const { data: athlete, error: athleteError } = await supabase
        .from('entities')
        .select('*')
        .eq('id', athleteId)
        .single();

    if (athleteError) throw athleteError;

    const { data: events, error: eventsError } = await supabase
        .from('events')
        .select('*')
        .eq('entity_id', athleteId)
        .order('start_time', { ascending: false });

    if (eventsError) throw eventsError;

    return { ...athlete, events };
};

// 4. Toggle Follow
export const toggleFollow = async (userId, entityId, isCurrentlyFollowing) => {
    if (isCurrentlyFollowing) {
        const { error } = await supabase.from('follows').delete().eq('user_id', userId).eq('entity_id', entityId);
        return !error;
    } else {
        const { error } = await supabase.from('follows').insert([{ user_id: userId, entity_id: entityId }]);
        return !error;
    }
};

// 5. User Feed (Fixed & Restored)
export const fetchUserFeed = async (userId) => {
    const { data: follows, error: followError } = await supabase
        .from('follows')
        .select('entity_id')
        .eq('user_id', userId);

    if (followError) return [];
    const followedIds = follows.map(f => f.entity_id);
    if (followedIds.length === 0) return [];

    const { data: events, error: eventError } = await supabase
        .from('events')
        .select(`*, entities (id, name, image_url, category, subcategory)`)
        .in('entity_id', followedIds)
        .order('start_time', { ascending: false })
        .limit(20);

    if (eventError) return [];
    return events;
};

// 6. Combined Events Breakdown (per-discipline legs of a Heptathlon/Pentathlon/Decathlon)
export const fetchCombinedEventLegs = async (parentEventId) => {
    const { data, error } = await supabase
        .from('events')
        .select('*')
        .eq('parent_event_id', parentEventId);

    if (error) {
        console.error('Error fetching combined event legs:', error);
        return [];
    }
    return data;
};

// 8. Orbit top list: each athlete's best mark in one event since `fromDate`
// (YYYY-MM-DD). Hand-timed marks and combined-event legs are left out; ties share a rank.
// gender: 'male' | 'female' | null (both).
export const fetchTopList = async (discipline, gender = null, fromDate = null, limit = 100) => {
    const params = { p_discipline: discipline, p_gender: gender, p_limit: limit };
    if (fromDate) params.p_from = fromDate;
    const { data, error } = await supabase.rpc('top_list', params);
    if (error) {
        console.error('Error fetching top list:', error);
        return [];
    }
    return data || [];
};

// 7. Event Results
export const fetchEventResults = async (title, eventKey) => {
    const { data, error } = await supabase
        .from('events')
        .select(`
            *,
            entities (
                id, 
                name, 
                image_url, 
                category, 
                subcategory, 
                nationality
            )
        `)
        .eq('title', title)
        .eq('event_key', eventKey);

    if (error) {
        console.error('Error fetching event results:', error);
        return [];
    }
    return data;
};