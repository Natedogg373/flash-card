import React from 'react';
import { View, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

type IconName = React.ComponentProps<typeof MaterialIcons>['name'];

export default function TabBarIcon({
  name,
  color,
  focused,
}: {
  name: IconName;
  color: string;
  focused: boolean;
}) {
  return (
    <View style={styles.wrap}>
      <MaterialIcons name={name} size={24} color={color} />
      <View style={[styles.indicator, focused ? styles.indicatorOn : styles.indicatorOff]} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 28,
  },
  indicator: {
    marginTop: 3,
    height: 3,
    width: 22,
    borderRadius: 2,
  },
  indicatorOn: {
    backgroundColor: '#007AFF',
  },
  indicatorOff: {
    backgroundColor: 'transparent',
  },
});
