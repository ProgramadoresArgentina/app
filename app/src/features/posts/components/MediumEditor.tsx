/**
 * Editor tipo Medium: una sola superficie de escritura sin bordes ni fondos
 * propios (usa el fondo de la pantalla). El título es el primer campo
 * (grande, una sola línea); Enter o tocar debajo pasa al cuerpo. Al
 * seleccionar texto aparece un popup flotante con Negrita / Lista / Link,
 * igual que el bubble menu de Medium. Implementado sobre un WebView propio
 * (contenteditable) porque ninguna librería de Expo Go da ese comportamiento
 * "de fábrica".
 */
import React, { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, Text, TextInput, View } from 'react-native';
import WebView, { type WebViewMessageEvent } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';

import { fonts, softUI, spacing, useTheme } from '@/theme';

export interface MediumEditorHandle {
  insertImage: (url: string) => void;
}

interface SelectionState {
  visible: boolean;
  x: number;
  y: number;
}

interface MediumEditorProps {
  initialTitle: string;
  initialBodyHtml: string;
  onChangeTitle: (title: string) => void;
  onChangeBodyHtml: (html: string) => void;
}

function buildHtml(opts: {
  initialTitle: string;
  initialBodyHtml: string;
  textColor: string;
  mutedColor: string;
  accentColor: string;
}): string {
  const { initialTitle, initialBodyHtml, textColor, mutedColor, accentColor } = opts;
  return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<style>
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body { margin: 0; padding: 0; background: transparent; }
  body { padding: 0 2px; }
  #title, #body { outline: none; border: none; background: transparent; color: ${textColor}; }
  #title {
    font-family: Georgia, 'Times New Roman', serif;
    font-weight: 700;
    font-size: 27px;
    line-height: 1.25;
    margin: 0 0 10px 0;
    white-space: pre-wrap;
    word-break: break-word;
  }
  #title:empty:before { content: 'Título'; color: ${mutedColor}; }
  #body {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 17px;
    line-height: 1.6;
    min-height: 200px;
  }
  #body p { margin: 0 0 14px 0; }
  #body:empty:before {
    content: 'Contá tu historia…'; color: ${mutedColor};
  }
  #body a { color: ${accentColor}; }
  #body ul, #body ol { padding-left: 22px; margin: 0 0 14px 0; }
  #body img { max-width: 100%; border-radius: 12px; margin: 6px 0; display: block; }
  #body blockquote { border-left: 3px solid ${accentColor}; margin: 0 0 14px 0; padding-left: 14px; color: ${mutedColor}; font-style: italic; }
</style>
</head>
<body>
  <div id="title" contenteditable="true"></div>
  <div id="body" contenteditable="true"></div>
  <script>
  (function () {
    var title = document.getElementById('title');
    var body = document.getElementById('body');
    title.innerText = ${JSON.stringify(initialTitle)};
    body.innerHTML = ${JSON.stringify(initialBodyHtml || '')};

    function post(msg) {
      window.ReactNativeWebView.postMessage(JSON.stringify(msg));
    }
    function reportHeight() {
      post({ type: 'height', height: document.documentElement.scrollHeight });
    }

    title.addEventListener('input', function () {
      post({ type: 'title', value: title.innerText });
      reportHeight();
    });
    body.addEventListener('input', function () {
      post({ type: 'body', value: body.innerHTML });
      reportHeight();
    });

    title.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        body.focus();
        var range = document.createRange();
        var sel = window.getSelection();
        range.selectNodeContents(body);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      }
    });

    document.body.addEventListener('click', function (e) {
      if (e.target === document.body) body.focus();
    });

    function updateSelection() {
      var sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed || !body.contains(sel.anchorNode)) {
        post({ type: 'selection', visible: false });
        return;
      }
      var rect = sel.getRangeAt(0).getBoundingClientRect();
      post({ type: 'selection', visible: true, x: rect.left + rect.width / 2, y: rect.top });
    }
    document.addEventListener('selectionchange', updateSelection);

    window.__exec = function (cmd) {
      body.focus();
      document.execCommand(cmd, false, null);
      post({ type: 'body', value: body.innerHTML });
    };
    window.__insertImage = function (url) {
      body.focus();
      document.execCommand('insertImage', false, url);
      post({ type: 'body', value: body.innerHTML });
      reportHeight();
    };
    window.__saveRange = function () {
      var sel = window.getSelection();
      if (sel && sel.rangeCount > 0) window.__savedRange = sel.getRangeAt(0).cloneRange();
    };
    window.__applyLink = function (url) {
      var sel = window.getSelection();
      sel.removeAllRanges();
      if (window.__savedRange) sel.addRange(window.__savedRange);
      document.execCommand('createLink', false, url);
      post({ type: 'body', value: body.innerHTML });
    };

    reportHeight();
  })();
  </script>
</body>
</html>`;
}

function BubbleButton({
  icon,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        width: 34,
        height: 34,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? 'rgba(255,255,255,0.12)' : 'transparent',
      })}
    >
      <Ionicons name={icon} size={17} color={softUI.textPrimary} />
    </Pressable>
  );
}

export const MediumEditor = forwardRef<MediumEditorHandle, MediumEditorProps>(function MediumEditor(
  { initialTitle, initialBodyHtml, onChangeTitle, onChangeBodyHtml },
  ref
) {
  const t = useTheme();
  const webviewRef = useRef<WebView>(null);
  const [height, setHeight] = useState(280);
  const [selection, setSelection] = useState<SelectionState>({ visible: false, x: 0, y: 0 });
  const [linkPromptOpen, setLinkPromptOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');

  const html = useMemo(
    () =>
      buildHtml({
        initialTitle,
        initialBodyHtml,
        textColor: t.colors.text,
        mutedColor: t.colors.textMuted,
        accentColor: t.colors.primary,
      }),
    // Solo se genera una vez: los cambios posteriores viven en el estado de
    // React Native, no requieren reconstruir el documento del WebView.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const exec = (cmd: string) => {
    webviewRef.current?.injectJavaScript(`window.__exec(${JSON.stringify(cmd)}); true;`);
  };

  const openLinkPrompt = () => {
    webviewRef.current?.injectJavaScript('window.__saveRange(); true;');
    setLinkUrl('');
    setLinkPromptOpen(true);
  };

  const confirmLink = () => {
    const raw = linkUrl.trim();
    setLinkPromptOpen(false);
    if (!raw) return;
    const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    webviewRef.current?.injectJavaScript(`window.__applyLink(${JSON.stringify(url)}); true;`);
  };

  useImperativeHandle(ref, () => ({
    insertImage: (url: string) => {
      webviewRef.current?.injectJavaScript(`window.__insertImage(${JSON.stringify(url)}); true;`);
    },
  }));

  const onMessage = (e: WebViewMessageEvent) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (msg.type === 'title') onChangeTitle(msg.value as string);
    else if (msg.type === 'body') onChangeBodyHtml(msg.value as string);
    else if (msg.type === 'height') setHeight(Math.max(280, Math.ceil(msg.height as number) + 16));
    else if (msg.type === 'selection') {
      setSelection(
        msg.visible ? { visible: true, x: msg.x as number, y: msg.y as number } : { visible: false, x: 0, y: 0 }
      );
      if (!msg.visible) setLinkPromptOpen(false);
    }
  };

  return (
    <View style={{ position: 'relative' }}>
      <WebView
        ref={webviewRef}
        originWhitelist={['*']}
        source={{ html }}
        onMessage={onMessage}
        style={{ height, backgroundColor: 'transparent' }}
        scrollEnabled={false}
        showsVerticalScrollIndicator={false}
        keyboardDisplayRequiresUserAction={false}
        hideKeyboardAccessoryView
        {...(Platform.OS === 'ios' ? { opaque: false } : {})}
      />

      {selection.visible && !linkPromptOpen ? (
        <View
          style={{
            position: 'absolute',
            left: Math.max(0, selection.x - 62),
            top: Math.max(0, selection.y - 44),
            flexDirection: 'row',
            gap: 2,
            backgroundColor: softUI.bgCardHover,
            borderRadius: 10,
            padding: 3,
            shadowColor: '#000',
            shadowOpacity: 0.4,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 3 },
            elevation: 8,
          }}
        >
          <BubbleButton icon="text" onPress={() => exec('bold')} />
          <BubbleButton icon="list" onPress={() => exec('insertUnorderedList')} />
          <BubbleButton icon="link" onPress={openLinkPrompt} />
        </View>
      ) : null}

      {linkPromptOpen ? (
        <View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: Math.max(0, selection.y - 4),
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing(2),
            backgroundColor: softUI.bgCardHover,
            borderRadius: 10,
            paddingHorizontal: spacing(3),
            paddingVertical: spacing(2),
            shadowColor: '#000',
            shadowOpacity: 0.4,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 3 },
            elevation: 8,
          }}
        >
          <TextInput
            autoFocus
            value={linkUrl}
            onChangeText={setLinkUrl}
            placeholder="https://…"
            placeholderTextColor={t.colors.textMuted}
            autoCapitalize="none"
            keyboardType="url"
            onSubmitEditing={confirmLink}
            style={{ flex: 1, color: t.colors.text, fontFamily: fonts.body, fontSize: 14 }}
          />
          <Pressable accessibilityRole="button" onPress={confirmLink}>
            <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 13.5, color: softUI.accent }}>Listo</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
});
