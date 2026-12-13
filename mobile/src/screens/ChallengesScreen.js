import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useTheme, spacing, radius } from '../theme';
import { mobileApi } from '../services/api';
import ChallengeCard from '../components/ChallengeCard';
import {
  CATEGORIES,
  DIFFICULTIES,
  generateLocalChallenge,
  isAnswerCorrect,
} from '../services/localChallengeEngine';

const DIFFICULTY_LABELS = {
  beginner: 'Beginner',
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  expert: 'Expert',
};

export default function ChallengesScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  // ── Controls State ────────────────────────────────────────────────────────
  const [selectedCategory, setSelectedCategory] = useState('math');
  const [selectedDifficulty, setSelectedDifficulty] = useState('medium');
  const [onlineMode, setOnlineMode] = useState(false);

  // ── Active Challenge State ────────────────────────────────────────────────
  const [challenge, setChallenge] = useState(null);
  const [sourceLabel, setSourceLabel] = useState('Offline Instant');
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [answer, setAnswer] = useState('');
  const [feedback, setFeedback] = useState(null); // { type: 'success'|'error'|'info', text: string }
  const [solvedCurrent, setSolvedCurrent] = useState(false);
  const [revealedAnswer, setRevealedAnswer] = useState(false);
  const [wrongAttemptsOnCurrent, setWrongAttemptsOnCurrent] = useState(0);

  // ── Session HUD State ─────────────────────────────────────────────────────
  const [streak, setStreak] = useState(0);
  const [solvedCount, setSolvedCount] = useState(0);
  const [totalSubmissions, setTotalSubmissions] = useState(0);
  const [totalSolveSeconds, setTotalSolveSeconds] = useState(0);

  const startTimeRef = useRef(Date.now());
  const requestIdRef = useRef(0);

  const loadChallenge = useCallback(async (category, difficulty, isOnline) => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    setVerifying(false);
    setAnswer('');
    setFeedback(null);
    setSolvedCurrent(false);
    setRevealedAnswer(false);
    setWrongAttemptsOnCurrent(0);

    if (!isOnline) {
      const local = {
        ...generateLocalChallenge(category, difficulty),
        _uid: `local-${reqId}-${Date.now()}`,
      };
      if (reqId !== requestIdRef.current) return;
      setChallenge(local);
      setSourceLabel(local.source === 'curated' ? 'Offline Curated' : 'Offline Instant');
      startTimeRef.current = Date.now();
      setLoading(false);
      return;
    }

    try {
      const response = await mobileApi.post(
        '/challenges/generate',
        { category, difficulty },
        { timeout: 10000 }
      );
      if (reqId !== requestIdRef.current) return;

      const data = response.data?.data || response.data;
      if (!data || !data.prompt) {
        throw new Error('Invalid challenge payload from server');
      }

      // Attach a unique client-side _uid so ChallengeCard always resets cleanly even if _id repeats
      const enriched = {
        ...data,
        _id: data._id || data.id || `online-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        _uid: `online-${reqId}-${Date.now()}`,
      };
      setChallenge(enriched);

      const src = String(enriched.source || '').toLowerCase();
      if (src.includes('llm') || src.includes('ai') || src.includes('gemini')) {
        setSourceLabel('AI Generated');
      } else if (src.includes('db') || src.includes('curated') || src.includes('bank')) {
        setSourceLabel('Curated Bank');
      } else if (src.includes('fallback') || src.includes('procedural')) {
        setSourceLabel('Server Procedural');
      } else {
        setSourceLabel('Online AI');
      }
      startTimeRef.current = Date.now();
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      const fallback = {
        ...generateLocalChallenge(category, difficulty),
        _uid: `fallback-${reqId}-${Date.now()}`,
      };
      setChallenge(fallback);
      setSourceLabel('Offline Fallback');
      startTimeRef.current = Date.now();
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadChallenge(selectedCategory, selectedDifficulty, onlineMode);
  }, [selectedCategory, selectedDifficulty, onlineMode, loadChallenge]);

  const handleSubmit = async (overrideAnswer) => {
    if (!challenge || solvedCurrent || revealedAnswer || verifying) return;

    const rawAnswer = typeof overrideAnswer === 'string' ? overrideAnswer : answer;
    if (!rawAnswer || !rawAnswer.trim()) {
      setFeedback({ type: 'info', text: 'Enter or select an answer first.' });
      return;
    }

    const elapsedSec = Math.max(0.5, Number(((Date.now() - startTimeRef.current) / 1000).toFixed(1)));
    const activeReqId = requestIdRef.current;
    setVerifying(true);

    let isCorrect = false;
    let serverFeedback = null;

    const shouldTryOnlineVerify = onlineMode && !challenge.is_local;
    const challengeCategory = challenge.category || selectedCategory;

    if (shouldTryOnlineVerify) {
      try {
        const res = await mobileApi.post(
          '/challenges/practice/verify',
          {
            challenge_id: challenge._id || challenge.id,
            category: challengeCategory,
            difficulty: challenge.difficulty || selectedDifficulty,
            user_answer: rawAnswer.trim(),
            expected_answer: challenge.correct_answer,
            correct_answer: challenge.correct_answer,
            time_taken_seconds: elapsedSec,
          },
          { timeout: 8000 }
        );
        if (activeReqId !== requestIdRef.current) return;
        const payload = res.data?.data || res.data;
        if (typeof payload?.is_correct === 'boolean') {
          isCorrect = payload.is_correct;
          serverFeedback = res.data?.message || payload?.message || null;
        } else {
          isCorrect = isAnswerCorrect(rawAnswer, challenge.correct_answer, challengeCategory);
        }
      } catch (err) {
        if (activeReqId !== requestIdRef.current) return;
        // Offline or endpoint unavailable — fall back seamlessly to strict local normalizer
        isCorrect = isAnswerCorrect(rawAnswer, challenge.correct_answer, challengeCategory);
      }
    } else {
      isCorrect = isAnswerCorrect(rawAnswer, challenge.correct_answer, challengeCategory);
    }

    if (activeReqId !== requestIdRef.current) return;
    setVerifying(false);
    setTotalSubmissions((prev) => prev + 1);

    if (isCorrect) {
      setSolvedCurrent(true);
      setStreak((prev) => prev + 1);
      setSolvedCount((prev) => prev + 1);
      setTotalSolveSeconds((prev) => prev + elapsedSec);
      setFeedback({
        type: 'success',
        text: serverFeedback || `Correct! Solved in ${elapsedSec.toFixed(1)}s`,
      });
    } else {
      setStreak(0);
      setWrongAttemptsOnCurrent((prev) => prev + 1);
      setFeedback({
        type: 'error',
        text: 'Not quite right — try again! (No spoiler yet)',
      });
    }
  };

  const handleRevealAnswer = () => {
    if (!challenge || solvedCurrent) return;
    setRevealedAnswer(true);
    setStreak(0);
    setFeedback({
      type: 'info',
      text: `Answer: ${challenge.correct_answer || 'Unavailable'}`,
    });
  };

  const handleNextChallenge = () => {
    loadChallenge(selectedCategory, selectedDifficulty, onlineMode);
  };

  const accuracyPct =
    totalSubmissions > 0 ? Math.round((solvedCount / totalSubmissions) * 100) : 0;
  const avgSpeedDisplay =
    solvedCount > 0 ? `${(totalSolveSeconds / solvedCount).toFixed(1)}s` : '—';

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* ── Top Mode Header ───────────────────────────────────────── */}
          <View style={styles.topRow}>
            <View>
              <Text style={styles.screenTitle}>Cognitive Gym</Text>
              <Text style={styles.screenSub}>Train your wake-up reflexes</Text>
            </View>

            <View style={styles.modeToggle}>
              <TouchableOpacity
                style={[styles.modeBtn, !onlineMode && styles.modeBtnActive]}
                onPress={() => setOnlineMode(false)}
                activeOpacity={0.8}
              >
                <Text style={[styles.modeBtnText, !onlineMode && styles.modeBtnTextActive]}>
                  ⚡ Offline
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modeBtn, onlineMode && styles.modeBtnActive]}
                onPress={() => setOnlineMode(true)}
                activeOpacity={0.8}
              >
                <Text style={[styles.modeBtnText, onlineMode && styles.modeBtnTextActive]}>
                  ✨ Online AI
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* ── Live Session HUD ──────────────────────────────────────── */}
          <View style={styles.hudRow}>
            <View style={styles.hudCard}>
              <Text style={styles.hudValue}>🔥 {streak}</Text>
              <Text style={styles.hudLabel}>Streak</Text>
            </View>
            <View style={styles.hudCard}>
              <Text style={styles.hudValue}>✅ {solvedCount}</Text>
              <Text style={styles.hudLabel}>Solved</Text>
            </View>
            <View style={styles.hudCard}>
              <Text style={styles.hudValue}>{accuracyPct}%</Text>
              <Text style={styles.hudLabel}>Accuracy</Text>
            </View>
            <View style={styles.hudCard}>
              <Text style={styles.hudValue}>⚡ {avgSpeedDisplay}</Text>
              <Text style={styles.hudLabel}>Avg Speed</Text>
            </View>
          </View>

          {/* ── 8-Category Horizontal Pill Selector ───────────────────── */}
          <Text style={styles.sectionLabel}>Category</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.pillRow}
          >
            {CATEGORIES.map((cat) => {
              const active = selectedCategory === cat.id;
              return (
                <TouchableOpacity
                  key={cat.id}
                  style={[styles.categoryPill, active && styles.categoryPillActive]}
                  onPress={() => setSelectedCategory(cat.id)}
                  activeOpacity={0.75}
                >
                  <Text style={styles.categoryPillEmoji}>{cat.emoji}</Text>
                  <Text
                    style={[
                      styles.categoryPillText,
                      active && styles.categoryPillTextActive,
                    ]}
                  >
                    {cat.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* ── 5-Tier Difficulty Selector ────────────────────────────── */}
          <Text style={styles.sectionLabel}>Difficulty</Text>
          <View style={styles.diffRow}>
            {DIFFICULTIES.map((tier) => {
              const active = selectedDifficulty === tier;
              return (
                <TouchableOpacity
                  key={tier}
                  style={[styles.diffPill, active && styles.diffPillActive]}
                  onPress={() => setSelectedDifficulty(tier)}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.diffPillText, active && styles.diffPillTextActive]}>
                    {DIFFICULTY_LABELS[tier]}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* ── Source Badge Row ──────────────────────────────────────── */}
          <View style={styles.metaRow}>
            <View style={styles.sourceBadge}>
              <Text style={styles.sourceBadgeText}>{sourceLabel}</Text>
            </View>
            {wrongAttemptsOnCurrent > 0 && !solvedCurrent && !revealedAnswer && (
              <Text style={styles.attemptsText}>
                Attempts: {wrongAttemptsOnCurrent}
              </Text>
            )}
          </View>

          {/* ── Active Challenge Card ─────────────────────────────────── */}
          {loading ? (
            <View style={styles.loadingCard}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.loadingText}>Generating challenge…</Text>
            </View>
          ) : (
            <ChallengeCard
              challenge={challenge}
              answer={answer}
              onChangeAnswer={setAnswer}
              onSubmitAnswer={handleSubmit}
              allowHints={true}
              disabled={verifying || solvedCurrent || revealedAnswer}
              submitLabel={verifying ? 'Checking…' : 'Check Answer'}
            />
          )}

          {/* ── Feedback Banner ───────────────────────────────────────── */}
          {feedback && (
            <View
              style={[
                styles.feedbackBanner,
                feedback.type === 'success' && styles.feedbackSuccess,
                feedback.type === 'error' && styles.feedbackError,
                feedback.type === 'info' && styles.feedbackInfo,
              ]}
            >
              <Text
                style={[
                  styles.feedbackText,
                  feedback.type === 'success' && styles.feedbackTextSuccess,
                  feedback.type === 'error' && styles.feedbackTextError,
                  feedback.type === 'info' && styles.feedbackTextInfo,
                ]}
              >
                {feedback.type === 'success'
                  ? '🎉 '
                  : feedback.type === 'error'
                  ? '❌ '
                  : 'ℹ️ '}
                {feedback.text}
              </Text>
            </View>
          )}

          {/* ── Action Footer (Reveal Answer + Next/Skip) ─────────────── */}
          <View style={styles.footerActions}>
            {!solvedCurrent && !revealedAnswer && challenge && (
              <TouchableOpacity
                style={styles.revealBtn}
                onPress={handleRevealAnswer}
                disabled={loading}
                activeOpacity={0.75}
              >
                <Text style={styles.revealBtnText}>👁️ Reveal Answer</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[
                styles.nextBtn,
                (solvedCurrent || revealedAnswer) && styles.nextBtnPrimary,
              ]}
              onPress={handleNextChallenge}
              disabled={loading}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.nextBtnText,
                  (solvedCurrent || revealedAnswer) && styles.nextBtnTextPrimary,
                ]}
              >
                {solvedCurrent || revealedAnswer ? 'Next Challenge →' : 'Skip Challenge ⏭️'}
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function makeStyles(colors) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    scroll: {
      padding: spacing.md,
      paddingBottom: 40,
    },
    topRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: spacing.md,
      gap: 10,
    },
    screenTitle: {
      fontSize: 22,
      fontWeight: '800',
      color: colors.onSurface,
    },
    screenSub: {
      fontSize: 12,
      color: colors.onSurfaceVariant,
      marginTop: 2,
    },
    modeToggle: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: radius.full,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      padding: 3,
    },
    modeBtn: {
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: radius.full,
    },
    modeBtnActive: {
      backgroundColor: colors.primaryContainer,
    },
    modeBtnText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.onSurfaceVariant,
    },
    modeBtnTextActive: {
      color: colors.onPrimary,
    },

    // ── HUD ──
    hudRow: {
      flexDirection: 'row',
      gap: 8,
      marginBottom: spacing.md,
    },
    hudCard: {
      flex: 1,
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      paddingVertical: 10,
      paddingHorizontal: 6,
      alignItems: 'center',
    },
    hudValue: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.onSurface,
    },
    hudLabel: {
      fontSize: 10,
      fontWeight: '600',
      color: colors.onSurfaceVariant,
      marginTop: 2,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },

    // ── Selectors ──
    sectionLabel: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.onSurfaceVariant,
      textTransform: 'uppercase',
      letterSpacing: 0.8,
      marginBottom: 6,
    },
    pillRow: {
      gap: 8,
      paddingBottom: spacing.sm,
      marginBottom: spacing.xs,
    },
    categoryPill: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      borderRadius: radius.full,
      paddingHorizontal: 13,
      paddingVertical: 8,
      gap: 6,
    },
    categoryPillActive: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primaryContainer,
    },
    categoryPillEmoji: {
      fontSize: 15,
    },
    categoryPillText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.onSurfaceVariant,
    },
    categoryPillTextActive: {
      color: colors.onPrimary,
    },

    diffRow: {
      flexDirection: 'row',
      gap: 6,
      marginBottom: spacing.md,
    },
    diffPill: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: 7,
      borderRadius: radius.sm,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
    },
    diffPillActive: {
      backgroundColor: colors.tertiaryContainer,
      borderColor: colors.tertiary,
    },
    diffPillText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.onSurfaceVariant,
    },
    diffPillTextActive: {
      color: colors.onTertiaryContainer,
    },

    // ── Meta Row ──
    metaRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: spacing.sm,
    },
    sourceBadge: {
      backgroundColor: colors.surfaceContainerHigh,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radius.full,
    },
    sourceBadgeText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.onSurfaceVariant,
    },
    attemptsText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.amberAccent,
    },

    // ── Loading ──
    loadingCard: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      paddingVertical: spacing.xxl,
      alignItems: 'center',
      justifyContent: 'center',
    },
    loadingText: {
      marginTop: 10,
      fontSize: 14,
      color: colors.onSurfaceVariant,
    },

    // ── Feedback ──
    feedbackBanner: {
      marginTop: spacing.md,
      borderRadius: radius.md,
      paddingVertical: 12,
      paddingHorizontal: 14,
      borderWidth: 1,
    },
    feedbackSuccess: {
      backgroundColor: colors.sageSuccess + '22',
      borderColor: colors.sageSuccess,
    },
    feedbackError: {
      backgroundColor: colors.errorContainer,
      borderColor: colors.error,
    },
    feedbackInfo: {
      backgroundColor: colors.surfaceContainerHigh,
      borderColor: colors.amberAccent,
    },
    feedbackText: {
      fontSize: 14,
      fontWeight: '700',
      textAlign: 'center',
    },
    feedbackTextSuccess: {
      color: colors.sageSuccess,
    },
    feedbackTextError: {
      color: colors.onErrorContainer,
    },
    feedbackTextInfo: {
      color: colors.amberAccent,
    },

    // ── Footer Actions ──
    footerActions: {
      flexDirection: 'row',
      gap: 10,
      marginTop: spacing.md,
    },
    revealBtn: {
      flex: 1,
      backgroundColor: colors.surfaceContainerHigh,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      borderRadius: radius.md,
      paddingVertical: 13,
      alignItems: 'center',
    },
    revealBtnText: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.onSurfaceVariant,
    },
    nextBtn: {
      flex: 1,
      backgroundColor: colors.surfaceContainerHigh,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      borderRadius: radius.md,
      paddingVertical: 13,
      alignItems: 'center',
    },
    nextBtnPrimary: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primaryContainer,
    },
    nextBtnText: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.onSurface,
    },
    nextBtnTextPrimary: {
      color: colors.onPrimary,
    },
  });
}
