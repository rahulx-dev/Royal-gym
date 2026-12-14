import React, { memo, useState } from 'react';
import { Text, StyleProp, ImageStyle, TextStyle } from 'react-native';
import { Image } from 'expo-image';

interface MemberAvatarProps {
  photoUri?: string;
  initials: string;
  imageStyle: StyleProp<ImageStyle>;
  textStyle: StyleProp<TextStyle>;
  allowFontScaling?: boolean;
}

/**
 * Renders member photo using expo-image (memory-disk cache + view recycling)
 * with automatic fallback to initials if the local file is missing or corrupt.
 */
const MemberAvatarInner: React.FC<MemberAvatarProps> = ({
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
        contentFit="cover"
        cachePolicy="memory-disk"
        recyclingKey={photoUri}
        transition={0}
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

export const MemberAvatar = memo(MemberAvatarInner);
