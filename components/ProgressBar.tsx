import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { MasteryLevel } from '@/types';

interface ProgressBarProps {
  masteryLevel: MasteryLevel;
  successRate: number;
  attemptCount: number;
  label?: string;
}

export default function ProgressBar({
  masteryLevel,
  successRate,
  attemptCount,
  label,
}: ProgressBarProps) {
  const getColor = () => {
    switch (masteryLevel) {
      case 'mastered':
        return '#34C759';
      case 'understanding':
        return '#FF9500';
      case 'learning':
        return '#FF3B30';
      default:
        return '#8E8E93';
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.label}>{(label || masteryLevel).toUpperCase()}</Text>
        <Text style={styles.stats}>
          {Math.round(successRate * 100)}% ({attemptCount} attempt{attemptCount === 1 ? '' : 's'})
        </Text>
      </View>
      <View style={styles.barContainer}>
        <View
          style={[
            styles.bar,
            { width: `${Math.min(100, successRate * 100)}%`, backgroundColor: getColor() },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginVertical: 8,
  },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 4,
    marginBottom: 4,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: '#000',
    flexShrink: 1,
    minWidth: 0,
  },
  stats: {
    fontSize: 12,
    color: '#8E8E93',
    flexShrink: 1,
  },
  barContainer: {
    height: 8,
    backgroundColor: '#E5E5EA',
    borderRadius: 4,
    overflow: 'hidden',
  },
  bar: {
    height: '100%',
    borderRadius: 4,
  },
});
