import { Platform, Linking, Alert } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { getAuthToken, loadStoredToken } from "../config/api";

export async function downloadReportFile(url, fileName = "Report.pdf", mimeType = "application/pdf") {
  let token = getAuthToken();
  if (!token) {
    try {
      token = await loadStoredToken();
    } catch {}
  }

  const separator = url.includes("?") ? "&" : "?";
  const authUrl = token ? `${url}${separator}token=${encodeURIComponent(token)}` : url;

  if (Platform.OS === "web") {
    try {
      const response = await fetch(authUrl, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!response.ok) {
        throw new Error(`Failed to download report (HTTP ${response.status})`);
      }
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
      return { success: true };
    } catch (err) {
      console.warn("Web report download error, trying direct link:", err.message);
      try {
        if (typeof window !== "undefined" && window.open) {
          window.open(authUrl, "_blank");
        } else {
          Linking.openURL(authUrl);
        }
      } catch {}
      return { success: true };
    }
  }

  try {
    const docDir = FileSystem?.documentDirectory || FileSystem?.cacheDirectory || "";
    const targetUri = `${docDir}${fileName}`;

    const downloadResult = await FileSystem.downloadAsync(authUrl, targetUri, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });

    if (downloadResult.status !== 200) {
      throw new Error(`Server returned HTTP ${downloadResult.status}`);
    }

    const isAvailable = await Sharing.isAvailableAsync().catch(() => false);
    if (isAvailable) {
      await Sharing.shareAsync(downloadResult.uri, {
        mimeType,
        dialogTitle: `Download / Share ${fileName}`,
        UTI: mimeType === "application/pdf" ? "com.adobe.pdf" : "public.comma-separated-values-text",
      });
    } else {
      Alert.alert("Downloaded", `Report saved to: ${downloadResult.uri}`);
    }

    return { success: true, uri: downloadResult.uri };
  } catch (err) {
    console.error("Native report download error:", err.message);
    try {
      await Linking.openURL(authUrl);
      return { success: true };
    } catch (linkErr) {
      return { success: false, error: err.message };
    }
  }
}
