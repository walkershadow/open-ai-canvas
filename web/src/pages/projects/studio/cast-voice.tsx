import { translate as translateStudio } from "@/i18n";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { App, Button, Select } from "antd";
import { Mic, MicOff, Pause, Play, Square, Upload, X } from "lucide-react";

import { useVoiceRecording } from "@/hooks/use-voice-recording";
import { clearDramaCastVoice, setDramaCastVoice, type DramaCast } from "@/services/api/drama";
import { listVoiceProfiles } from "@/services/api/projects";
import { getResourceAccess, resolveResourceAccessURL, resourceStorageKey, uploadResourceFile } from "@/services/api/resources";

const VOICE_PROFILES_KEY = ["voice-profiles"] as const;
const MAX_SAMPLE_BYTES = 20 * 1024 * 1024;
const MAX_RECORD_SECONDS = 30;
const AUDIO_ACCEPT = "audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/aac,audio/flac,audio/ogg,audio/webm,.mp3,.wav,.m4a,.aac,.flac,.ogg,.opus,.webm";

/** 试听服务端的声音样本；换样本或卸载时停止播放。 */
function useSamplePlayer(resourceId: string) {
    const { message } = App.useApp();
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const requestRef = useRef(0);
    const [playing, setPlaying] = useState(false);
    useEffect(() => {
        setPlaying(false);
        return () => {
            requestRef.current++;
            const audio = audioRef.current;
            if (audio) {
                audio.onended = null;
                audio.onerror = null;
                audio.pause();
                audio.removeAttribute("src");
                audio.load();
            }
            audioRef.current = null;
        };
    }, [resourceId]);
    const toggle = async () => {
        if (!resourceId) return;
        const audio = audioRef.current || (audioRef.current = new Audio());
        const version = ++requestRef.current;
        if (playing) {
            audio.pause();
            setPlaying(false);
            return;
        }
        setPlaying(true);
        try {
            const access = await getResourceAccess(resourceStorageKey(resourceId), "display", "playback");
            if (version !== requestRef.current) return;
            audio.src = resolveResourceAccessURL(access.url);
            audio.onended = () => setPlaying(false);
            audio.onerror = () => {
                setPlaying(false);
                message.error(translateStudio("studioCopy.s5e721a7e6073"));
            };
            await audio.play();
            if (version !== requestRef.current) audio.pause();
        } catch (error) {
            if (version !== requestRef.current) return;
            setPlaying(false);
            message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s308bdcc1a7f1"));
        }
    };
    return { playing, toggle };
}

/** 卡片与参考面板共用声音状态和试听入口。 */
export function CastVoicePreview({ resourceId, name }: { resourceId?: string; name: string }) {
    const player = useSamplePlayer(resourceId || "");
    return (
        <button
            type="button"
            className="drama-voice-preview"
            disabled={!resourceId}
            aria-label={
                resourceId
                    ? translateStudio("studioCopy.s56fef321ee41", { p0: player.playing ? translateStudio("canvasA.outbox.pause") : translateStudio("settings.preferences.previewSound"), p1: name })
                    : translateStudio("studioCopy.sb0435f5a3c5f", { p0: name })
            }
            onClick={(event) => {
                event.stopPropagation();
                void player.toggle();
            }}
        >
            {player.playing ? <Pause className="size-3.5" /> : resourceId ? <Play className="size-3.5" /> : <MicOff className="size-3.5" />}
            {resourceId ? (player.playing ? translateStudio("studioCopy.s879f568f3b36") : translateStudio("studioCopy.se14f78a1604c")) : translateStudio("studioCopy.s32040fae72c0")}
        </button>
    );
}

/**
 * 角色声音：从声音库选一条带样本的声音，或上传 / 录制一段角色的声音。视频模型支持参考音频时，
 * 该角色开口的剧情段会带上这段样本；不支持时按声线描述生成。造型沿用所属角色的声音。
 */
export function CastVoiceField({ projectId, cast, restyle, onChanged }: { projectId: string; cast: DramaCast; restyle: boolean; onChanged: () => void }) {
    const { message } = App.useApp();
    const queryClient = useQueryClient();
    const fileRef = useRef<HTMLInputElement>(null);
    const profilesQuery = useQuery({ queryKey: VOICE_PROFILES_KEY, queryFn: listVoiceProfiles, staleTime: 60_000 });
    // 只有带样本音频的声音能随视频请求发送；只有音色名的内置声音不列出。
    const profiles = (profilesQuery.data?.profiles || []).filter((profile) => profile.status === "active" && profile.sampleResourceId);
    const current = profiles.find((profile) => profile.id === cast.voiceProfileId);
    const sampleId = cast.voiceSampleResourceId || "";
    const player = useSamplePlayer(sampleId);
    const done = (result: { affectedSegments: number }, text: string) => {
        message.success(result.affectedSegments ? translateStudio("studioCopy.s76baa0f0a150", { p0: text, p1: result.affectedSegments }) : text);
        void queryClient.invalidateQueries({ queryKey: VOICE_PROFILES_KEY });
        onChanged();
    };
    const bind = useMutation({
        mutationFn: (input: { voiceProfileId?: string; sampleResourceId?: string; voiceName?: string }) => setDramaCastVoice(projectId, cast.id, { ...input, restyleSegments: restyle }),
        onSuccess: (result) => done(result, translateStudio("studioCopy.s01c8369f8f37")),
        onError: (error) => message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s4f2e8764f6a3")),
    });
    const upload = useMutation({
        mutationFn: async ({ file, name }: { file: Blob; name: string }) => {
            const resource = await uploadResourceFile(file, "audio", { fileName: name });
            return setDramaCastVoice(projectId, cast.id, { sampleResourceId: resource.id, voiceName: name.replace(/\.[^.]+$/, "").slice(0, 60), restyleSegments: restyle });
        },
        onSuccess: (result) => done(result, translateStudio("studioCopy.s9208028c20f1")),
        onError: (error) => message.error(error instanceof Error ? error.message : translateStudio("library.assets.batch.uploadFailed")),
    });
    const clear = useMutation({
        mutationFn: () => clearDramaCastVoice(projectId, cast.id, restyle),
        onSuccess: (result) => done(result, translateStudio("studioCopy.s08a441380fe3")),
        onError: (error) => message.error(error instanceof Error ? error.message : translateStudio("studioCopy.s2952f4853185")),
    });
    const busy = bind.isPending || upload.isPending || clear.isPending;
    const recorder = useVoiceRecording({
        maxDuration: MAX_RECORD_SECONDS,
        onComplete: (blob) => {
            const extension = blob.type.includes("ogg") ? "ogg" : blob.type.includes("mp4") ? "m4a" : "webm";
            upload.mutate({ file: blob, name: translateStudio("studioCopy.s1a7985926c32", { p0: cast.name, p1: extension }) });
        },
    });
    useEffect(() => recorder.cancel, [projectId, cast.id, recorder.cancel]);
    const recording = recorder.state !== "idle";
    const finishRecording = () => recorder.stop();
    return (
        <div className="drama-voice">
            <div className="drama-voice-current">
                <button
                    type="button"
                    className="drama-voice-play"
                    disabled={!sampleId}
                    aria-label={
                        sampleId
                            ? translateStudio("studioCopy.s2b4c0fe69d91", { p0: player.playing ? translateStudio("canvasA.outbox.pause") : translateStudio("settings.preferences.previewSound"), p1: cast.name })
                            : translateStudio("studioCopy.s2e9c1c59a011")
                    }
                    onClick={() => void player.toggle()}
                >
                    {player.playing ? <Pause className="size-3.5" /> : sampleId ? <Play className="size-3.5" /> : <Mic className="size-3.5" />}
                </button>
                <span className="min-w-0 flex-1 truncate">{sampleId ? current?.name || translateStudio("studioCopy.s486393489a67") : translateStudio("studioCopy.sd5d118f45b2b")}</span>
                {sampleId ? <Button size="small" type="text" icon={<X className="size-3.5" />} loading={clear.isPending} disabled={busy && !clear.isPending} aria-label={translateStudio("studioCopy.s14fae34ebb04")} onClick={() => clear.mutate()} /> : null}
            </div>
            {recording ? (
                <div className="drama-voice-recording" role="status">
                    <span className="drama-voice-dot" aria-hidden="true" />
                    {translateStudio("studioCopy.s5254d30be60f")}
                    {Math.floor(recorder.duration)} / {MAX_RECORD_SECONDS}
                    {translateStudio("studioCopy.s9dcdc2b289b9")}
                    <span className="flex-1" />
                    <Button size="small" onClick={() => recorder.cancel()}>
                        {translateStudio("studioCopy.s2cd0f3be8738")}
                    </Button>
                    <Button size="small" type="primary" icon={<Square className="size-3" />} onClick={() => void finishRecording()}>
                        {translateStudio("studioCopy.sc0b3fbff51cc")}
                    </Button>
                </div>
            ) : (
                <div className="drama-voice-actions">
                    <Select
                        size="small"
                        className="min-w-0 flex-1"
                        value={current?.id ?? null}
                        placeholder={profilesQuery.isLoading ? translateStudio("studioCopy.s4170a7cf9822") : profiles.length ? translateStudio("studioCopy.s18adb3e9a3ba") : translateStudio("studioCopy.s9a2281147703")}
                        options={profiles.map((profile) => ({ value: profile.id, label: profile.name }))}
                        disabled={busy || !profiles.length}
                        showSearch
                        optionFilterProp="label"
                        aria-label={translateStudio("studioCopy.s18adb3e9a3ba")}
                        onChange={(id: string | null) => {
                            if (id && id !== cast.voiceProfileId) bind.mutate({ voiceProfileId: id });
                        }}
                    />
                    <Button size="small" icon={<Upload className="size-3.5" />} loading={upload.isPending} disabled={busy && !upload.isPending} onClick={() => fileRef.current?.click()}>
                        {translateStudio("library.assets.form.upload")}
                    </Button>
                    <Button
                        size="small"
                        icon={<Mic className="size-3.5" />}
                        disabled={busy || recorder.starting}
                        loading={recorder.starting}
                        onClick={() =>
                            void recorder.start().catch(() => {
                                message.error(translateStudio("studioCopy.s6b451de44065"));
                            })
                        }
                    >
                        {translateStudio("studioCopy.s4b6ef790032f")}
                    </Button>
                </div>
            )}
            {recorder.error ? <p className="drama-voice-error">{recorder.error}</p> : null}
            <input
                ref={fileRef}
                type="file"
                accept={AUDIO_ACCEPT}
                className="hidden"
                aria-label={translateStudio("studioCopy.sbb7769920126", { p0: cast.name })}
                onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (!file) return;
                    if (file.size > MAX_SAMPLE_BYTES) {
                        message.warning(translateStudio("studioCopy.s4264cd4d15f1"));
                        return;
                    }
                    upload.mutate({ file, name: file.name });
                }}
            />
        </div>
    );
}
