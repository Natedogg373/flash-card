import { Tabs } from 'expo-router';
import { Platform, StyleSheet, Text } from 'react-native';
import TabBarIcon from '@/components/TabBarIcon';

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#007AFF',
        tabBarInactiveTintColor: '#8E8E93',
        tabBarActiveBackgroundColor: '#E8F1FF',
        tabBarInactiveBackgroundColor: 'transparent',
        tabBarLabelStyle: styles.label,
        tabBarItemStyle: styles.item,
        tabBarStyle: styles.bar,
        tabBarHideOnKeyboard: false,
        ...(Platform.OS === 'web' ? { tabBarPosition: 'top' as const } : {}),
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Study',
          tabBarLabel: ({ focused, color }) => (
            <Text style={[styles.label, { color, fontWeight: focused ? '800' : '500' }]}>Study</Text>
          ),
          tabBarIcon: ({ color, focused }) => (
            <TabBarIcon name="school" color={color} focused={focused} />
          ),
          tabBarAccessibilityLabel: 'Study, home',
          tabBarButtonTestID: 'tab-study',
        }}
      />
      <Tabs.Screen
        name="create"
        options={{
          title: 'Create',
          tabBarLabel: ({ focused, color }) => (
            <Text style={[styles.label, { color, fontWeight: focused ? '800' : '500' }]}>Create</Text>
          ),
          tabBarIcon: ({ color, focused }) => (
            <TabBarIcon name="add-circle" color={color} focused={focused} />
          ),
          tabBarAccessibilityLabel: 'Create',
          tabBarButtonTestID: 'tab-create',
        }}
      />
      <Tabs.Screen
        name="piles"
        options={{
          title: 'Piles',
          tabBarLabel: ({ focused, color }) => (
            <Text style={[styles.label, { color, fontWeight: focused ? '800' : '500' }]}>Piles</Text>
          ),
          tabBarIcon: ({ color, focused }) => (
            <TabBarIcon name="folder" color={color} focused={focused} />
          ),
          tabBarAccessibilityLabel: 'Piles',
          tabBarButtonTestID: 'tab-piles',
        }}
      />
      <Tabs.Screen
        name="progress"
        options={{
          title: 'Progress',
          tabBarLabel: ({ focused, color }) => (
            <Text style={[styles.label, { color, fontWeight: focused ? '800' : '500' }]}>Progress</Text>
          ),
          tabBarIcon: ({ color, focused }) => (
            <TabBarIcon name="assessment" color={color} focused={focused} />
          ),
          tabBarAccessibilityLabel: 'Progress',
          tabBarButtonTestID: 'tab-progress',
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: '#F8F8F8',
    borderTopWidth: Platform.OS === 'web' ? 0 : StyleSheet.hairlineWidth,
    borderBottomWidth: Platform.OS === 'web' ? StyleSheet.hairlineWidth : 0,
    borderColor: '#C7C7CC',
    minHeight: 56,
    height: 56,
    paddingTop: 4,
    paddingBottom: 4,
  },
  item: {
    borderRadius: 8,
    marginHorizontal: 1,
    paddingVertical: 4,
    minHeight: 48,
    minWidth: 44,
    justifyContent: 'center',
  },
  label: {
    fontSize: 11,
    marginBottom: 0,
  },
});
