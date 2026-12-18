import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    View, Text, FlatList, ActivityIndicator, StyleSheet, TouchableOpacity, ScrollView
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { useNavigation } from '@react-navigation/native';
import { fetchTopList } from '../services/api';
import { getFlagEmoji } from '../utils/flagHelper';
import { formatShortDate } from '../utils/marks';

// Orbit's own top lists: each athlete's best mark in an event, from the results we hold.
// Names must match events.result.discipline_clean exactly.
const EVENTS = [
    '100m', '200m', '400m', '800m', '1,500m', 'Mile', '3,000m', '5,000m', '10,000m',
    '100mH', '110mH', '400mH', '3,000mSC',
    'High Jump', 'Pole Vault', 'Long Jump', 'Triple Jump',
    'Shot Put', 'Discus Throw', 'Hammer Throw', 'Javelin Throw',
    'Decathlon', 'Heptathlon',
    '10km Road', 'Half Marathon', 'Marathon',
    '60m', '60mH',
];

const GENDERS = [
    { id: 'male', name: 'Men' },
    { id: 'female', name: 'Women' },
];

const isoDate = (d) => d.toISOString().slice(0, 10);
const PERIODS = [
    { id: '12m', name: 'Last 12 months', from: () => { const d = new Date(); d.setFullYear(d.getFullYear() - 1); return isoDate(d); } },
    { id: 'year', name: String(new Date().getFullYear()), from: () => `${new Date().getFullYear()}-01-01` },
    { id: 'all', name: 'All time', from: () => '1900-01-01' },
];

const getInitials = (name) => {
    if (!name) return '';
    const parts = name.trim().split(' ');
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
};

export default function TopListScreen({ route }) {
    const navigation = useNavigation();
    const params = route?.params || {};
    const [discipline, setDiscipline] = useState(params.discipline || '100m');
    const [gender, setGender] = useState(params.gender === 'female' ? 'female' : 'male');
    const [period, setPeriod] = useState('12m');
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const requestId = useRef(0);

    // An event opened from an athlete page (e.g. a youth hurdles height) may not be in
    // the standard list - show it first so it can be selected.
    const events = useMemo(
        () => (EVENTS.includes(discipline) ? EVENTS : [discipline, ...EVENTS]),
        [discipline]
    );

    useEffect(() => {
        const id = ++requestId.current;
        setLoading(true);
        const from = PERIODS.find(p => p.id === period).from();
        fetchTopList(discipline, gender, from, 100).then((data) => {
            if (id !== requestId.current) return; // a newer selection has replaced this one
            setRows(data);
            setLoading(false);
        });
    }, [discipline, gender, period]);

    const renderPill = (label, selected, onPress, key) => (
        <TouchableOpacity
            key={key}
            onPress={onPress}
            style={[styles.pill, selected && styles.pillSelected]}
        >
            <Text style={[styles.pillText, selected && styles.pillTextSelected]}>{label}</Text>
        </TouchableOpacity>
    );

    const renderRow = ({ item }) => {
        const hasImage = !!item.image_url;
        return (
            <TouchableOpacity
                style={styles.card}
                onPress={() => navigation.push('AthleteDetail', { athleteId: item.entity_id })}
            >
                <Text style={[styles.rank, item.rank <= 3 && styles.topRank]}>{item.rank}</Text>
                {hasImage ? (
                    <Image
                        source={{ uri: item.image_url }}
                        style={styles.avatar}
                        contentFit="cover"
                        contentPosition="top center"
                        transition={200}
                    />
                ) : (
                    <View style={[styles.avatar, styles.initialsContainer]}>
                        <Text style={styles.initialsText}>{getInitials(item.name)}</Text>
                    </View>
                )}
                <View style={styles.info}>
                    <Text style={styles.name} numberOfLines={1}>
                        {item.name} {getFlagEmoji(item.nationality)}
                    </Text>
                    <Text style={styles.meet} numberOfLines={1}>
                        {formatShortDate(item.result_date)} · {item.meet}
                    </Text>
                </View>
                <Text style={styles.mark}>{item.mark}</Text>
            </TouchableOpacity>
        );
    };

    return (
        <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
            <View style={styles.filters}>
                <View style={styles.row}>
                    {GENDERS.map(g => renderPill(g.name, gender === g.id, () => setGender(g.id), g.id))}
                    <View style={styles.spacer} />
                    {PERIODS.map(p => renderPill(p.name, period === p.id, () => setPeriod(p.id), p.id))}
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.eventRow}>
                    {events.map(ev => renderPill(ev, discipline === ev, () => setDiscipline(ev), ev))}
                </ScrollView>
            </View>

            {loading ? (
                <ActivityIndicator style={{ marginTop: 40 }} size="large" color="#7F56D9" />
            ) : (
                <FlatList
                    data={rows}
                    renderItem={renderRow}
                    keyExtractor={(item) => item.event_id}
                    contentContainerStyle={styles.listContent}
                    ListEmptyComponent={
                        <Text style={styles.empty}>No results for this event and period yet.</Text>
                    }
                    ListFooterComponent={rows.length > 0 ? (
                        <Text style={styles.note}>
                            Best mark per athlete from results in Orbit. Hand-timed marks and
                            combined-event legs aren't included.
                        </Text>
                    ) : null}
                />
            )}
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#FFFFFF' },
    filters: { paddingTop: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: '#F2F4F7' },
    row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
    spacer: { flex: 1 },
    eventRow: { paddingVertical: 10 },
    pill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: '#F2F4F7', marginRight: 6, marginBottom: 4 },
    pillSelected: { backgroundColor: '#7F56D9' },
    pillText: { fontSize: 13, fontWeight: '500', color: '#344054' },
    pillTextSelected: { color: '#FFFFFF' },

    listContent: { padding: 16 },
    card: { flexDirection: 'row', alignItems: 'center', padding: 10, marginBottom: 8, backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: '#EAECF0' },
    rank: { width: 32, fontSize: 16, fontWeight: '700', color: '#667085', textAlign: 'center' },
    topRank: { color: '#7F56D9' },
    avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#F2F4F7', marginLeft: 4 },
    initialsContainer: { justifyContent: 'center', alignItems: 'center', backgroundColor: '#E4E7EC' },
    initialsText: { fontSize: 15, fontWeight: '600', color: '#475467' },
    info: { flex: 1, marginLeft: 10, marginRight: 8 },
    name: { fontSize: 15, fontWeight: '600', color: '#101828' },
    meet: { fontSize: 12, color: '#667085', marginTop: 2 },
    mark: { fontSize: 16, fontWeight: '700', color: '#101828' },
    empty: { textAlign: 'center', color: '#667085', marginTop: 40 },
    note: { textAlign: 'center', color: '#98A2B3', fontSize: 12, marginTop: 8, paddingHorizontal: 16 },
});
