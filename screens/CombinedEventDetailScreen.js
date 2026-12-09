import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fetchCombinedEventLegs } from '../services/api';

export default function CombinedEventDetailScreen({ route }) {
    const { title, parentEventId } = route.params;
    const [legs, setLegs] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => { loadLegs(); }, []);

    const loadLegs = async () => {
        const data = await fetchCombinedEventLegs(parentEventId);
        setLegs(data);
        setLoading(false);
    };

    const formatRank = (placeStr) => {
        if (!placeStr) return '-';
        const n = parseInt(String(placeStr).replace(/[^0-9]/g, ''), 10);
        if (isNaN(n)) return '-';
        const s = ["th", "st", "nd", "rd"];
        const v = n % 100;
        return n + (s[(v - 20) % 10] || s[v] || s[0]);
    };

    const renderItem = ({ item }) => {
        const result = item.result || {};
        return (
            <View style={styles.card}>
                <View style={styles.infoCol}>
                    <Text style={styles.nameText}>{result.discipline_clean || 'Event'}</Text>
                    <Text style={styles.subText}>{result.mark || '-'}</Text>
                </View>
                <View style={styles.rightCol}>
                    <Text style={styles.rankText}>{formatRank(result.place)}</Text>
                    {result.points != null && (
                        <Text style={styles.pointsText}>{result.points} pts</Text>
                    )}
                </View>
            </View>
        );
    };

    return (
        <SafeAreaView style={styles.container}>
            <View style={styles.header}>
                <Text style={styles.headerTitle}>{title}</Text>
                <Text style={styles.headerDate}>Event Breakdown</Text>
            </View>
            {loading ? (<ActivityIndicator style={{ marginTop: 50 }} size="large" color="#7F56D9" />) : (
                <FlatList
                    data={legs}
                    renderItem={renderItem}
                    keyExtractor={(item) => item.id}
                    contentContainerStyle={{ padding: 16 }}
                    ListEmptyComponent={
                        <Text style={{ color: '#667085', textAlign: 'center', marginTop: 40 }}>
                            No breakdown available yet.
                        </Text>
                    }
                />
            )}
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#FFFFFF' },
    header: { padding: 16, backgroundColor: '#F9FAFB', borderBottomWidth: 1, borderColor: '#EAECF0' },
    headerTitle: { fontSize: 18, fontWeight: '700', color: '#101828', marginBottom: 4 },
    headerDate: { fontSize: 14, color: '#667085' },
    card: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: '#EAECF0',
        padding: 16, marginBottom: 12,
    },
    infoCol: { flex: 1 },
    nameText: { fontSize: 16, fontWeight: '600', color: '#101828' },
    subText: { fontSize: 14, color: '#667085', marginTop: 2 },
    rightCol: { alignItems: 'flex-end' },
    rankText: { fontSize: 18, fontWeight: '800', color: '#7F56D9' },
    pointsText: { fontSize: 13, color: '#667085', marginTop: 2 },
});
