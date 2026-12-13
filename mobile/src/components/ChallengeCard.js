import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { useTheme, spacing, radius } from '../theme';

const STROOP_SWATCH_MAP = {
  RED: '#EF4444',
  BLUE: '#3B82F6',
  GREEN: '#22C55E',
  YELLOW: '#EAB308',
  PURPLE: '#A855F7',
  ORANGE: '#F97316',
  PINK: '#EC4899',
  CYAN: '#06B6D4',
  TEAL: '#14B8A6',
  INDIGO: '#6366F1',
};

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export default function ChallengeCard({
  challenge,
  answer = '',
  onChangeAnswer,
  onSubmitAnswer,
  allowHints = false,
  disabled = false,
  submitLabel = 'Submit Answer',
}) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);

  // Unique key so regenerated challenges (client _uid, online _id, or offline id) reset cleanly
  const challengeKey = challenge?._uid || challenge?._id || challenge?.id || challenge?.prompt || 'none';

  // ── Hint state ────────────────────────────────────────────────────────────
  const hintsList = useMemo(() => {
    if (!challenge) return [];
    if (Array.isArray(challenge.hints) && challenge.hints.length > 0) {
      return challenge.hints.filter(Boolean);
    }
    if (typeof challenge.hint === 'string' && challenge.hint.trim()) {
      return [challenge.hint.trim()];
    }
    return [];
  }, [challenge]);

  const [showHint, setShowHint] = useState(false);

  // ── Memory countdown state ────────────────────────────────────────────────
  const isMemoryWithTimer = Boolean(
    challenge &&
      Number(challenge.memorize_seconds) > 0 &&
      (challenge.sequence || challenge.hidden_prompt)
  );
  const totalMemorizeMs = isMemoryWithTimer ? Number(challenge.memorize_seconds) * 1000 : 0;
  const [remainingMs, setRemainingMs] = useState(totalMemorizeMs);
  const [memoryHidden, setMemoryHidden] = useState(!isMemoryWithTimer);

  useEffect(() => {
    setShowHint(false);

    if (!isMemoryWithTimer) {
      setMemoryHidden(true);
      setRemainingMs(0);
      return;
    }

    const total = Number(challenge.memorize_seconds) * 1000;
    const endAt = Date.now() + total;
    setRemainingMs(total);
    setMemoryHidden(false);

    const interval = setInterval(() => {
      const left = Math.max(0, endAt - Date.now());
      setRemainingMs(left);
      if (left <= 0) {
        clearInterval(interval);
        setMemoryHidden(true);
      }
    }, 100);

    return () => clearInterval(interval);
  }, [challengeKey, isMemoryWithTimer, challenge?.memorize_seconds]);

  // ── Word scramble tiles state ─────────────────────────────────────────────
  const initialLetters = useMemo(() => {
    if (!challenge) return [];
    if (Array.isArray(challenge.letters) && challenge.letters.length > 0) {
      return challenge.letters.map((l) => String(l).toUpperCase());
    }
    if (typeof challenge.scrambled_word === 'string' && challenge.scrambled_word.trim()) {
      return challenge.scrambled_word
        .replace(/\s+/g, '')
        .split('')
        .map((l) => l.toUpperCase());
    }
    return [];
  }, [challengeKey, challenge?.letters, challenge?.scrambled_word]);

  const isWordScramble = initialLetters.length > 0;

  const [wordTiles, setWordTiles] = useState(initialLetters);

  useEffect(() => {
    setWordTiles(initialLetters);
  }, [challengeKey, initialLetters]);

  if (!challenge) {
    return (
      <View style={styles.card}>
        <Text style={styles.promptText}>Loading challenge…</Text>
      </View>
    );
  }

  // ── Challenge Type Detection ──────────────────────────────────────────────
  const hasOptions = Array.isArray(challenge.options) && challenge.options.length > 0;
  const isStroop = Boolean(challenge.word && challenge.ink_hex && hasOptions);
  const isMultipleChoice = !isStroop && !isWordScramble && hasOptions;

  const handleOptionPress = (optionValue) => {
    if (disabled) return;
    if (onChangeAnswer) onChangeAnswer(optionValue);
    if (onSubmitAnswer) onSubmitAnswer(optionValue);
  };

  const handleTilePress = (letter) => {
    if (disabled) return;
    if (onChangeAnswer) {
      onChangeAnswer((answer || '') + letter);
    }
  };

  const handleShuffleTiles = () => {
    setWordTiles((prev) => shuffleArray(prev));
  };

  const handleSubmitPress = () => {
    if (disabled) return;
    if (onSubmitAnswer) onSubmitAnswer(answer);
  };

  // ── Render ────────────────────────────────────────────────────────────────
  const categoryLabel = String(challenge.category || 'challenge').toUpperCase();
  const difficultyLabel = String(challenge.difficulty || 'medium').toUpperCase();
  const memorizeProgressPct =
    totalMemorizeMs > 0 ? Math.max(0, Math.min(100, (remainingMs / totalMemorizeMs) * 100)) : 0;
  const remainingSecsDisplay = Math.ceil(remainingMs / 1000);

  return (
    <View style={styles.card}>
      {/* Card Header Badges */}
      <View style={styles.badgeRow}>
        <View style={styles.categoryBadge}>
          <Text style={styles.categoryBadgeText}>{categoryLabel}</Text>
        </View>
        <View style={styles.difficultyBadge}>
          <Text style={styles.difficultyBadgeText}>{difficultyLabel}</Text>
        </View>
      </View>

      {/* 1. STROOP UI */}
      {isStroop ? (
        <View style={styles.section}>
          <Text style={styles.helperPrompt}>
            {challenge.prompt || 'Tap the INK COLOR of the word (not what it says):'}
          </Text>

          <View style={styles.stroopStage}>
            <Text
              style={[
                styles.stroopWord,
                { color: challenge.ink_hex || colors.primary },
              ]}
            >
              {String(challenge.word || '').toUpperCase()}
            </Text>
          </View>

          <View style={styles.stroopGrid}>
            {(challenge.options || []).map((opt, idx) => {
              const upper = String(opt).toUpperCase();
              const swatchColor = STROOP_SWATCH_MAP[upper] || colors.primary;
              const isSelected = String(answer).toUpperCase() === upper;
              return (
                <TouchableOpacity
                  key={`${opt}-${idx}`}
                  style={[
                    styles.stroopPill,
                    isSelected && styles.optionSelected,
                    disabled && styles.disabledBtn,
                  ]}
                  onPress={() => handleOptionPress(opt)}
                  disabled={disabled}
                  activeOpacity={0.75}
                >
                  <View style={[styles.swatchDot, { backgroundColor: swatchColor }]} />
                  <Text style={styles.stroopPillText}>{upper}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ) : isMemoryWithTimer ? (
        /* 2. MEMORY TWO-PHASE UI */
        <View style={styles.section}>
          {!memoryHidden ? (
            <>
              <Text style={styles.helperPrompt}>
                {challenge.prompt || 'Memorize this sequence before it disappears:'}
              </Text>

              {challenge.sequence ? (
                <View style={styles.sequenceBox}>
                  <Text style={styles.sequenceText}>{challenge.sequence}</Text>
                </View>
              ) : null}

              <View style={styles.timerHeaderRow}>
                <Text style={styles.timerLabel}>⏱️ Memorizing…</Text>
                <Text style={styles.timerValue}>{remainingSecsDisplay}s</Text>
              </View>
              <View style={styles.progressTrack}>
                <View
                  style={[styles.progressFill, { width: `${memorizeProgressPct}%` }]}
                />
              </View>
              <Text style={styles.memorizeNote}>
                Input unlocks automatically when the code hides.
              </Text>
            </>
          ) : (
            <>
              <View style={styles.hiddenBanner}>
                <Text style={styles.hiddenBannerText}>🔒 Sequence Hidden — Recall Now</Text>
              </View>
              <Text style={styles.promptText}>
                {challenge.hidden_prompt || 'Enter the sequence you memorized:'}
              </Text>

              {hasOptions ? (
                <View style={styles.optionsList}>
                  {challenge.options.map((opt, idx) => {
                    const isSelected =
                      String(answer).trim().toLowerCase() === String(opt).trim().toLowerCase();
                    return (
                      <TouchableOpacity
                        key={`${opt}-${idx}`}
                        style={[
                          styles.optionPill,
                          isSelected && styles.optionSelected,
                          disabled && styles.disabledBtn,
                        ]}
                        onPress={() => handleOptionPress(opt)}
                        disabled={disabled}
                        activeOpacity={0.75}
                      >
                        <View style={styles.optionLetterBadge}>
                          <Text style={styles.optionLetterText}>
                            {OPTION_LETTERS[idx] || idx + 1}
                          </Text>
                        </View>
                        <Text style={styles.optionText}>{opt}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ) : (
                <>
                  <TextInput
                    style={styles.input}
                    placeholder="Type the memorized code"
                    placeholderTextColor={colors.outline}
                    value={answer}
                    onChangeText={onChangeAnswer}
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!disabled}
                    onSubmitEditing={handleSubmitPress}
                    returnKeyType="done"
                  />

                  <TouchableOpacity
                    style={[styles.submitBtn, disabled && styles.disabledBtn]}
                    onPress={handleSubmitPress}
                    disabled={disabled}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.submitBtnText}>{submitLabel}</Text>
                  </TouchableOpacity>
                </>
              )}
            </>
          )}
        </View>
      ) : isWordScramble ? (
        /* 3. WORD SCRAMBLE UI */
        <View style={styles.section}>
          <Text style={styles.helperPrompt}>
            {challenge.prompt || 'Unscramble the letters to form a valid word:'}
          </Text>

          <View style={styles.tilesWrap}>
            {wordTiles.map((letter, idx) => (
              <TouchableOpacity
                key={`${letter}-${idx}`}
                style={styles.letterTile}
                onPress={() => handleTilePress(letter)}
                disabled={disabled}
                activeOpacity={0.7}
              >
                <Text style={styles.letterTileText}>{letter}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.wordControlsRow}>
            <TouchableOpacity
              style={styles.secondaryChipBtn}
              onPress={handleShuffleTiles}
              disabled={disabled}
            >
              <Text style={styles.secondaryChipText}>🔀 Shuffle Tiles</Text>
            </TouchableOpacity>
            {Boolean(answer) && (
              <TouchableOpacity
                style={styles.secondaryChipBtn}
                onPress={() => onChangeAnswer && onChangeAnswer('')}
                disabled={disabled}
              >
                <Text style={styles.secondaryChipText}>✕ Clear</Text>
              </TouchableOpacity>
            )}
          </View>

          <TextInput
            style={styles.input}
            placeholder="Tap tiles or type the word"
            placeholderTextColor={colors.outline}
            value={answer}
            onChangeText={onChangeAnswer}
            autoCapitalize="characters"
            autoCorrect={false}
            editable={!disabled}
            onSubmitEditing={handleSubmitPress}
            returnKeyType="done"
          />

          <TouchableOpacity
            style={[styles.submitBtn, disabled && styles.disabledBtn]}
            onPress={handleSubmitPress}
            disabled={disabled}
            activeOpacity={0.8}
          >
            <Text style={styles.submitBtnText}>{submitLabel}</Text>
          </TouchableOpacity>
        </View>
      ) : isMultipleChoice ? (
        /* 4. MULTIPLE CHOICE UI */
        <View style={styles.section}>
          <Text style={styles.promptText}>{challenge.prompt}</Text>

          <View style={styles.optionsList}>
            {challenge.options.map((opt, idx) => {
              const isSelected =
                String(answer).trim().toLowerCase() === String(opt).trim().toLowerCase();
              return (
                <TouchableOpacity
                  key={`${opt}-${idx}`}
                  style={[
                    styles.optionPill,
                    isSelected && styles.optionSelected,
                    disabled && styles.disabledBtn,
                  ]}
                  onPress={() => handleOptionPress(opt)}
                  disabled={disabled}
                  activeOpacity={0.75}
                >
                  <View style={styles.optionLetterBadge}>
                    <Text style={styles.optionLetterText}>
                      {OPTION_LETTERS[idx] || idx + 1}
                    </Text>
                  </View>
                  <Text style={styles.optionText}>{opt}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ) : (
        /* 5. STANDARD TEXT / NUMERIC INPUT UI */
        <View style={styles.section}>
          <Text style={styles.promptText}>{challenge.prompt}</Text>

          <TextInput
            style={styles.input}
            placeholder="Enter your answer"
            placeholderTextColor={colors.outline}
            value={answer}
            onChangeText={onChangeAnswer}
            autoCapitalize="none"
            autoCorrect={false}
            editable={!disabled}
            onSubmitEditing={handleSubmitPress}
            returnKeyType="done"
          />

          <TouchableOpacity
            style={[styles.submitBtn, disabled && styles.disabledBtn]}
            onPress={handleSubmitPress}
            disabled={disabled}
            activeOpacity={0.8}
          >
            <Text style={styles.submitBtnText}>{submitLabel}</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Optional Practice Hint Drawer */}
      {allowHints && hintsList.length > 0 && (
        <View style={styles.hintWrapper}>
          <TouchableOpacity
            style={styles.hintToggleBtn}
            onPress={() => setShowHint((prev) => !prev)}
            activeOpacity={0.75}
          >
            <Text style={styles.hintToggleText}>
              {showHint ? '🙈 Hide Hint' : '💡 Show Hint'}
            </Text>
          </TouchableOpacity>

          {showHint && (
            <View style={styles.hintBox}>
              {hintsList.map((h, i) => (
                <Text key={i} style={styles.hintText}>
                  • {h}
                </Text>
              ))}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

function makeStyles(colors, isDark) {
  return StyleSheet.create({
    card: {
      width: '100%',
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      padding: spacing.md,
    },
    badgeRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: spacing.md,
    },
    categoryBadge: {
      backgroundColor: colors.surfaceContainerHigh,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radius.full,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
    },
    categoryBadgeText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.primary,
      letterSpacing: 0.7,
    },
    difficultyBadge: {
      backgroundColor: colors.tertiaryContainer,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radius.full,
    },
    difficultyBadgeText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.onTertiaryContainer,
      letterSpacing: 0.6,
    },
    section: {
      width: '100%',
    },
    helperPrompt: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.onSurfaceVariant,
      textAlign: 'center',
      marginBottom: spacing.md,
      lineHeight: 22,
    },
    promptText: {
      fontSize: 21,
      fontWeight: '700',
      color: colors.onSurface,
      textAlign: 'center',
      lineHeight: 30,
      marginBottom: spacing.md,
    },

    // ── Stroop ──
    stroopStage: {
      backgroundColor: isDark ? colors.surfaceContainerLowest : '#1e1b24',
      borderRadius: radius.lg,
      paddingVertical: spacing.lg,
      paddingHorizontal: spacing.md,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.md,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
    },
    stroopWord: {
      fontSize: 42,
      fontWeight: '900',
      letterSpacing: 3,
      textAlign: 'center',
    },
    stroopGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      gap: 10,
    },
    stroopPill: {
      width: '48%',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceContainerHigh,
      borderWidth: 1.5,
      borderColor: colors.outlineVariant,
      borderRadius: radius.md,
      paddingVertical: 14,
      paddingHorizontal: 12,
      gap: 8,
    },
    swatchDot: {
      width: 14,
      height: 14,
      borderRadius: radius.full,
    },
    stroopPillText: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.onSurface,
      letterSpacing: 0.6,
    },

    // ── Memory ──
    sequenceBox: {
      backgroundColor: colors.surfaceContainerHigh,
      borderRadius: radius.md,
      borderWidth: 1.5,
      borderColor: colors.primary,
      paddingVertical: spacing.lg,
      paddingHorizontal: spacing.md,
      alignItems: 'center',
      marginBottom: spacing.md,
    },
    sequenceText: {
      fontSize: 32,
      fontWeight: '900',
      color: colors.onSurface,
      letterSpacing: 4,
      textAlign: 'center',
    },
    timerHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 6,
    },
    timerLabel: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.onSurfaceVariant,
    },
    timerValue: {
      fontSize: 14,
      fontWeight: '800',
      color: colors.amberAccent,
    },
    progressTrack: {
      width: '100%',
      height: 8,
      backgroundColor: colors.surfaceContainerHigh,
      borderRadius: radius.full,
      overflow: 'hidden',
      marginBottom: spacing.sm,
    },
    progressFill: {
      height: '100%',
      backgroundColor: colors.primaryContainer,
      borderRadius: radius.full,
    },
    memorizeNote: {
      fontSize: 12,
      color: colors.onSurfaceVariant,
      textAlign: 'center',
      fontStyle: 'italic',
    },
    hiddenBanner: {
      backgroundColor: colors.surfaceContainerHigh,
      borderRadius: radius.sm,
      paddingVertical: 8,
      paddingHorizontal: 12,
      alignItems: 'center',
      marginBottom: spacing.sm,
    },
    hiddenBannerText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.amberAccent,
    },

    // ── Word Scramble ──
    tilesWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: 8,
      marginBottom: spacing.md,
    },
    letterTile: {
      minWidth: 44,
      height: 48,
      paddingHorizontal: 10,
      backgroundColor: colors.surfaceContainerHigh,
      borderWidth: 1.5,
      borderColor: colors.primary,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    letterTileText: {
      fontSize: 22,
      fontWeight: '900',
      color: colors.onSurface,
    },
    wordControlsRow: {
      flexDirection: 'row',
      justifyContent: 'center',
      gap: 10,
      marginBottom: spacing.md,
    },
    secondaryChipBtn: {
      backgroundColor: colors.surfaceContainer,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      borderRadius: radius.full,
      paddingHorizontal: 14,
      paddingVertical: 6,
    },
    secondaryChipText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.onSurfaceVariant,
    },

    // ── Multiple Choice ──
    optionsList: {
      gap: 10,
    },
    optionPill: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceContainerHigh,
      borderWidth: 1.5,
      borderColor: colors.outlineVariant,
      borderRadius: radius.md,
      paddingVertical: 13,
      paddingHorizontal: 14,
    },
    optionSelected: {
      borderColor: colors.primary,
      backgroundColor: colors.surfaceContainerHighest,
    },
    optionLetterBadge: {
      width: 28,
      height: 28,
      borderRadius: radius.full,
      backgroundColor: colors.surfaceContainer,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 12,
    },
    optionLetterText: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.primary,
    },
    optionText: {
      flex: 1,
      fontSize: 16,
      fontWeight: '600',
      color: colors.onSurface,
    },

    // ── Standard Input + Submit ──
    input: {
      width: '100%',
      borderWidth: 1.5,
      borderColor: colors.outlineVariant,
      borderRadius: radius.md,
      paddingVertical: 14,
      paddingHorizontal: 16,
      fontSize: 20,
      fontWeight: '600',
      textAlign: 'center',
      backgroundColor: colors.surfaceContainer,
      color: colors.onSurface,
      marginBottom: spacing.md,
    },
    submitBtn: {
      width: '100%',
      backgroundColor: colors.primaryContainer,
      paddingVertical: 15,
      borderRadius: radius.md,
      alignItems: 'center',
    },
    submitBtnText: {
      color: colors.onPrimary,
      fontWeight: '800',
      fontSize: 17,
    },
    disabledBtn: {
      opacity: 0.55,
    },

    // ── Hints ──
    hintWrapper: {
      marginTop: spacing.md,
      borderTopWidth: 1,
      borderTopColor: colors.outlineVariant,
      paddingTop: spacing.sm,
    },
    hintToggleBtn: {
      alignSelf: 'center',
      paddingHorizontal: 14,
      paddingVertical: 6,
      borderRadius: radius.full,
      backgroundColor: colors.surfaceContainer,
    },
    hintToggleText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.amberAccent,
    },
    hintBox: {
      marginTop: spacing.sm,
      backgroundColor: colors.surfaceContainer,
      borderRadius: radius.sm,
      padding: spacing.sm,
      borderLeftWidth: 3,
      borderLeftColor: colors.amberAccent,
    },
    hintText: {
      fontSize: 13,
      color: colors.onSurfaceVariant,
      lineHeight: 19,
    },
  });
}
