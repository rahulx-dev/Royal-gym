import React, { useEffect, useState, useRef } from 'react';
import { Text, TextStyle, StyleProp } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { formatRupees } from '../../utils/format';

interface NumberTickerProps {
  value: number;
  duration?: number;
  isCurrency?: boolean;
  style?: StyleProp<TextStyle>;
  prefix?: string;
  suffix?: string;
}

export const NumberTicker: React.FC<NumberTickerProps> = ({
  value,
  duration = 280,
  isCurrency = false,
  style,
  prefix = '',
  suffix = '',
}) => {
  const reducedMotion = useReducedMotion();
  const [displayValue, setDisplayValue] = useState(value);
  const prevValueRef = useRef(value);

  useEffect(() => {
    const startValue = prevValueRef.current;
    const endValue = value;
    prevValueRef.current = value;

    if (startValue === endValue || reducedMotion) {
      setDisplayValue(endValue);
      return;
    }

    const totalSteps = 6;
    const stepMs = Math.max(32, Math.round(duration / totalSteps));
    let currentStep = 0;

    const timer = setInterval(() => {
      currentStep += 1;
      const progress = Math.min(currentStep / totalSteps, 1);
      const ease = 1 - Math.pow(1 - progress, 3);
      const next = Math.round(startValue + (endValue - startValue) * ease);
      setDisplayValue(next);

      if (currentStep >= totalSteps) {
        clearInterval(timer);
        setDisplayValue(endValue);
      }
    }, stepMs);

    return () => clearInterval(timer);
  }, [value, duration, reducedMotion]);

  const formattedText = isCurrency
    ? formatRupees(displayValue)
    : `${prefix}${displayValue.toLocaleString('en-IN')}${suffix}`;

  return (
    <Text
      style={[{ fontVariant: ['tabular-nums'] }, style]}
      numberOfLines={1}
      ellipsizeMode="clip"
      allowFontScaling={false}
    >
      {formattedText}
    </Text>
  );
};
