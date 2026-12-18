import React, { useEffect, useState, useMemo } from 'react';
import {
    View, Text, FlatList, ActivityIndicator, StyleSheet,
    TouchableOpacity, Linking, Alert, Modal, TouchableWithoutFeedback
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { fetchAthleteProfile } from '../services/api';
import { getFlagEmoji } from '../utils/flagHelper';
import { computeBests, formatShortDate } from '../utils/marks';

const DISPLAY_NAMES = {
    "place_rank": "Place", "rank": "Place", "pos": "Place",
    "mark": "Mark", "discipline_clean": "Event", "event": "Event",
    "round_label": "Round", "round": "Round", "phase": "Round",
    "wind": "Wind", "venue": "Location", "date": "Date"
};
const HIDDEN_FIELDS = ['id', 'hidden_id', 'event_name_raw', 'athlete_id', 'entity_id', 'event_key'];

const getInitials = (name) => {
    if (!name) return '';
    const parts = name.trim().split(' ');
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
};

export default function AthleteDetailScreen({ route }) {
    const { athleteId } = route.params;
    const navigation = useNavigation();
    const [profile, setProfile] = useState(null);
    const [loading, setLoading] = useState(true);
    const [isModalVisible, setModalVisible] = useState(false);

    useEffect(() => { loadProfile(); }, []);

    const loadProfile = async () => {
        try {
            const data = await fetchAthleteProfile(athleteId);
            setProfile(data);
        } catch (e) { console.error(e); }
        finally { setLoading(false); }
    };

    const eventsSummary = useMemo(() => {
        if (!profile?.events) return '';
        const set = new Set();
        profile.events.forEach(e => {
            const r = e.result;
            if (!r) return;
            let discipline = r.discipline_clean || r.discipline || r.event;
            if (discipline) {
                discipline = discipline.replace(/ Short Track/gi, '').replace(/ Indoor/gi, '').trim();
                set.add(discipline);
            }
        });
        return Array.from(set).sort().join(', ');
    }, [profile]);

    const sortedEvents = useMemo(() => {
        if (!profile?.events) return [];
        const getRoundScore = (event) => {
            const text = (event.title + " " + JSON.stringify(event.result)).toLowerCase();
            if (text.includes('final') && !text.includes('semi')) return 100;
            if (text.includes('semi')) return 90;
            if (text.includes('quarter')) return 80;
            if (text.includes('round 1')) return 50;
            return 0;
        };
        // Combined-events legs (60m, Long Jump, ...) are linked via parent_event_id
        // and only shown via the parent card's "View Full Breakdown" drill-down -
        // otherwise a single Heptathlon would clutter this list with 6+ extra cards.
        return [...profile.events]
            .filter(e => !e.parent_event_id)
            .sort((a, b) => {
                const dateA = new Date(a.start_time).getTime();
                const dateB = new Date(b.start_time).getTime();
                if (dateA !== dateB) return dateB - dateA;
                return getRoundScore(b) - getRoundScore(a);
            });
    }, [profile]);

    // Personal best + season best per event (from the numeric mark columns).
    const bests = useMemo(() => computeBests(profile?.events), [profile]);
    const seasonYear = new Date().getFullYear();

    const openTopList = (discipline) =>
        navigation.push('TopList', { discipline, gender: profile?.gender });

    const renderBests = () => {
        if (bests.length === 0) return null;
        return (
            <View style={styles.bestsCard}>
                <View style={styles.bestsHeaderRow}>
                    <Text style={[styles.bestsHeaderText, styles.bestsEventCol]}>Event</Text>
                    <Text style={[styles.bestsHeaderText, styles.bestsMarkCol]}>PB</Text>
                    <Text style={[styles.bestsHeaderText, styles.bestsMarkCol]}>SB {seasonYear}</Text>
                </View>
                {bests.map((b, i) => (
                    <TouchableOpacity
                        key={b.discipline}
                        style={[styles.bestsRow, i === bests.length - 1 && styles.bestsRowLast]}
                        onPress={() => openTopList(b.discipline)}
                        activeOpacity={0.7}
                    >
                        <Text style={[styles.bestsEvent, styles.bestsEventCol]} numberOfLines={1}>{b.discipline}</Text>
                        <View style={styles.bestsMarkCol}>
                            <Text style={styles.bestsMark}>{b.pb ? b.pb.result.mark : '-'}</Text>
                            {b.pb && <Text style={styles.bestsDate}>{formatShortDate(b.pb.start_time)}</Text>}
                        </View>
                        <View style={styles.bestsMarkCol}>
                            <Text style={[styles.bestsMark, !b.sb && styles.bestsEmpty]}>{b.sb ? b.sb.result.mark : '-'}</Text>
                        </View>
                    </TouchableOpacity>
                ))}
            </View>
        );
    };

    const formatKey = (key) => DISPLAY_NAMES[key] || key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    const getOrdinal = (n) => { const s = ["th", "st", "nd", "rd"]; const v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
    const formatValue = (key, value) => {
        if (!value) return '-';
        if (key.toLowerCase().includes('rank') || key.toLowerCase().includes('place') || key.toLowerCase() === 'pos') {
            const num = parseInt(String(value).replace(/[^0-9]/g, ''), 10);
            if (!isNaN(num)) return getOrdinal(num);
        }
        if (typeof value === 'string') return value.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        return String(value);
    };
    const getPlaceInfo = (resultObj) => {
        if (!resultObj) return null;
        const placeKey = Object.keys(resultObj).find(k => ['place_rank', 'rank', 'pos', 'place'].includes(k.toLowerCase()));
        if (placeKey) return { key: placeKey, value: formatValue(placeKey, resultObj[placeKey]) };
        return null;
    };
    const getSortedEntries = (resultObj) => {
        if (!resultObj) return [];
        const getPriority = (k) => {
            const key = k.toLowerCase();
            if (key.includes('discipline') || key.includes('event')) return 1;
            if (key.includes('mark') || key.includes('time')) return 2;
            if (key.includes('round')) return 3;
            if (key.includes('wind')) return 4;
            return 5;
        };
        return Object.entries(resultObj).sort(([a], [b]) => getPriority(a) - getPriority(b));
    };

    if (loading) return <ActivityIndicator style={{ marginTop: 50 }} size="large" color="#7F56D9" />;

    const hasImage = !!profile?.image_url;
    const initials = getInitials(profile?.name);

    return (
        // 🟢 FIX: 'edges' prop prevents double padding at the top
        <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
            <View style={styles.header}>
                <View style={styles.headerRow}>
                    <TouchableOpacity
                        style={styles.avatarContainer}
                        onPress={() => hasImage && setModalVisible(true)}
                        activeOpacity={hasImage ? 0.7 : 1}
                    >
                        {hasImage ? (
                            <Image
                                source={{ uri: profile.image_url }}
                                style={styles.avatar}
                                contentFit="cover"
                                contentPosition="top center"
                                transition={200}
                            />
                        ) : (
                            <View style={[styles.avatar, styles.initialsContainer]}>
                                <Text style={styles.initialsTextBig}>{initials}</Text>
                            </View>
                        )}
                    </TouchableOpacity>

                    <View style={styles.infoContainer}>
                        <Text style={styles.name} numberOfLines={2} adjustsFontSizeToFit>{profile?.name}</Text>

                        <View style={styles.metaRow}>
                            {profile?.nationality && (
                                <View style={styles.pill}>
                                    <Text style={styles.flag}>{getFlagEmoji(profile.nationality)}</Text>
                                    <Text style={styles.metaText}>{profile.nationality}</Text>
                                </View>
                            )}
                            {profile?.birth_date && (
                                <View style={styles.pill}>
                                    <Text style={styles.metaText}>
                                        {new Date(profile.birth_date).getFullYear()}
                                    </Text>
                                </View>
                            )}
                        </View>

                        {eventsSummary.length > 0 ? (
                            <Text style={styles.eventsText} numberOfLines={1}>
                                {eventsSummary}
                            </Text>
                        ) : (
                            <Text style={styles.category}>{profile?.subcategory || profile?.category || 'Athlete'}</Text>
                        )}
                    </View>
                </View>
            </View>

            <View style={styles.content}>
                <FlatList
                    data={sortedEvents}
                    ListHeaderComponent={
                        <>
                            {bests.length > 0 && <Text style={styles.sectionTitle}>Personal Bests</Text>}
                            {renderBests()}
                            <Text style={styles.sectionTitle}>Recent Results</Text>
                        </>
                    }
                    keyExtractor={(item) => item.id}
                    contentContainerStyle={{ paddingBottom: 20 }}
                    renderItem={({ item }) => {
                        const placeInfo = getPlaceInfo(item.result);
                        const goToEvent = () => navigation.push('EventDetail', { title: item.title, eventKey: item.event_key, date: item.start_time });

                        return (
                            <TouchableOpacity style={styles.eventCard} onPress={goToEvent} activeOpacity={0.7}>
                                <View style={styles.cardHeader}>
                                    <View style={styles.headerLeft}>
                                        <Text style={styles.eventTitle}>{item.title}</Text>
                                        <Text style={styles.eventDate}>{new Date(item.start_time).toLocaleDateString()}</Text>
                                    </View>
                                    {placeInfo && (
                                        <View style={styles.headerRight}>
                                            <Text style={styles.bigPlaceText}>{placeInfo.value}</Text>
                                        </View>
                                    )}
                                </View>
                                <View style={styles.divider} />

                                <View style={styles.statsContainer}>
                                    {item.result && typeof item.result === 'object' ? (
                                        getSortedEntries(item.result).map(([key, value]) => {
                                            if (HIDDEN_FIELDS.includes(key) || key === placeInfo?.key) return null;
                                            return (
                                                <View key={key} style={styles.statRow}>
                                                    <Text style={styles.statLabel}>{formatKey(key)}</Text>
                                                    <Text style={styles.statValue}>{formatValue(key, value)}</Text>
                                                </View>
                                            );
                                        })
                                    ) : (<Text style={{ color: '#666' }}>No detailed results.</Text>)}

                                    {item.is_parent && (
                                        <TouchableOpacity
                                            style={styles.breakdownLink}
                                            onPress={() => navigation.push('CombinedEventDetail', { parentEventId: item.id, title: item.title })}
                                        >
                                            <Text style={styles.breakdownLinkText}>View Full Breakdown ›</Text>
                                        </TouchableOpacity>
                                    )}
                                </View>
                            </TouchableOpacity>
                        );
                    }}
                />
            </View>

            <Modal
                visible={isModalVisible}
                transparent={true}
                animationType="fade"
                onRequestClose={() => setModalVisible(false)}
            >
                <TouchableWithoutFeedback onPress={() => setModalVisible(false)}>
                    <View style={styles.modalOverlay}>
                        <View style={styles.modalContent}>
                            <Image
                                source={{ uri: profile?.image_url }}
                                style={styles.modalImage}
                                contentFit="contain"
                            />

                            <View style={styles.attributionContainer}>
                                <Text style={styles.attributionTitle}>Image Attribution</Text>
                                <Text style={styles.attributionText}>
                                    Licensed under: {profile?.image_license || 'Unknown'}
                                </Text>
                                <Text style={styles.attributionSource}>
                                    Source: Wikimedia Commons
                                </Text>
                                {profile?.image_source_page && (
                                    <TouchableOpacity onPress={() => Linking.openURL(profile.image_source_page)}>
                                        <Text style={styles.linkText}>Visit Source Page</Text>
                                    </TouchableOpacity>
                                )}
                            </View>
                        </View>
                    </View>
                </TouchableWithoutFeedback>
            </Modal>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#FFFFFF' },

    // 🟢 UPDATED: Reduced paddingVertical to 8 (was 12) to pull content up
    header: { paddingVertical: 8, paddingHorizontal: 16, backgroundColor: '#F9FAFB', borderBottomWidth: 1, borderColor: '#EAECF0' },
    headerRow: { flexDirection: 'row', alignItems: 'center' },

    avatarContainer: { width: 80, height: 80, marginRight: 16, position: 'relative' },
    avatar: { width: '100%', height: '100%', borderRadius: 40, borderWidth: 2, borderColor: '#FFFFFF', backgroundColor: '#F2F4F7' },
    initialsContainer: { justifyContent: 'center', alignItems: 'center', backgroundColor: '#E4E7EC' },
    initialsTextBig: { fontSize: 24, fontWeight: '700', color: '#475467' },

    infoContainer: { flex: 1, justifyContent: 'center' },
    name: { fontSize: 22, fontWeight: '700', color: '#101828', marginBottom: 4 },

    metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 4 },
    pill: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, borderWidth: 1, borderColor: '#D0D5DD' },
    flag: { fontSize: 14, marginRight: 4 },
    metaText: { fontSize: 13, color: '#344054', fontWeight: '600' },

    eventsText: { fontSize: 14, color: '#667085', fontWeight: '500' },
    category: { color: '#7F56D9', fontSize: 14, fontWeight: '500' },

    content: { flex: 1, paddingHorizontal: 16 },
    // 🟢 TIGHTER MARGINS for Section Title
    sectionTitle: { fontSize: 18, fontWeight: '600', color: '#101828', marginTop: 12, marginBottom: 8 },

    bestsCard: { borderRadius: 12, borderWidth: 1, borderColor: '#EAECF0', backgroundColor: '#FFFFFF', marginBottom: 4 },
    bestsHeaderRow: { flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 8, backgroundColor: '#F9FAFB', borderTopLeftRadius: 12, borderTopRightRadius: 12, borderBottomWidth: 1, borderBottomColor: '#EAECF0' },
    bestsHeaderText: { fontSize: 12, fontWeight: '600', color: '#667085', textTransform: 'uppercase' },
    bestsRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F2F4F7' },
    bestsRowLast: { borderBottomWidth: 0 },
    bestsEventCol: { flex: 1.3, marginRight: 8 },
    bestsMarkCol: { flex: 1, alignItems: 'flex-end', textAlign: 'right' },
    bestsEvent: { fontSize: 14, fontWeight: '600', color: '#101828' },
    bestsMark: { fontSize: 15, fontWeight: '700', color: '#101828' },
    bestsDate: { fontSize: 11, color: '#98A2B3', marginTop: 1 },
    bestsEmpty: { color: '#D0D5DD', fontWeight: '500' },

    eventCard: { backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: '#EAECF0', marginBottom: 16, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 2, elevation: 2 },
    cardHeader: { padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#F9FAFB', borderTopLeftRadius: 12, borderTopRightRadius: 12 },
    headerLeft: { flex: 1, marginRight: 10 },
    headerRight: { justifyContent: 'center', alignItems: 'flex-end' },
    eventTitle: { fontSize: 16, fontWeight: '700', color: '#101828' },
    eventDate: { fontSize: 14, color: '#667085', marginTop: 2 },
    bigPlaceText: { fontSize: 24, fontWeight: '800', color: '#7F56D9', textAlign: 'right' },
    divider: { height: 1, backgroundColor: '#EAECF0' },
    statsContainer: { padding: 16 },
    statRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
    statLabel: { fontSize: 14, color: '#667085', fontWeight: '500' },
    statValue: { fontSize: 14, color: '#101828', fontWeight: '600' },
    breakdownLink: { marginTop: 4, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#EAECF0' },
    breakdownLinkText: { fontSize: 14, color: '#7F56D9', fontWeight: '600' },

    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center', padding: 20 },
    modalContent: { width: '100%', alignItems: 'center' },
    modalImage: { width: 300, height: 300, borderRadius: 12, backgroundColor: '#333' },
    attributionContainer: { marginTop: 20, backgroundColor: 'white', padding: 16, borderRadius: 12, width: '100%', alignItems: 'center' },
    attributionTitle: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
    attributionText: { fontSize: 14, color: '#444', marginBottom: 4 },
    attributionSource: { fontSize: 14, color: '#666', marginBottom: 8 },
    linkText: { color: '#7F56D9', fontWeight: '600', fontSize: 14 }
});