import React, { useState } from 'react';
import { Image, Text, StyleProp, ImageStyle, TextStyle } from 'react-native';

interface MemberAvatarProps {
  photoUri?: string;
  initials: string;
  imageStyle: StyleProp<ImageStyle>;
  textStyle: StyleProp<TextStyle>;
  allowFontScaling?: boolean;
}

/**
 * Renders member photo with automatic fallback to initials if the local file
 * is missing, deleted (e.g., OS cache cleanup), or fails to decode.
 */
export const MemberAvatar: React.FC<MemberAvatarProps> = ({
  photoUri,
  initials,
  imageStyle,
  textStyle,
  allowFontScaling = false,
}) => {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const isFailed = Boolean(photoUri && failedUri === photoUri);

  if (photoUri && !isFailed) {
    return (
      <Image
        source={{ uri: photoUri }}
        style={imageStyle}
        onError={() => setFailedUri(photoUri)}
      />
    );
  }

  return (
    <Text style={textStyle} allowFontScaling={allowFontScaling}>
      {initials}
    </Text>
  );
};
