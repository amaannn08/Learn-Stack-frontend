import { useState } from 'react';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim();
const SCENES_ENDPOINT = import.meta.env.VITE_SCENES_ENDPOINT || '/api/thinking/scenes';
const SHOTS_ENDPOINT = import.meta.env.VITE_SHOTS_ENDPOINT || '/api/thinking/shots';
const PROMPTS_ENDPOINT = import.meta.env.VITE_PROMPTS_ENDPOINT || '/api/thinking/prompts';
const IMAGES_ENDPOINT = import.meta.env.VITE_IMAGES_ENDPOINT || '/api/thinking/images';
const VIDEOS_ENDPOINT = import.meta.env.VITE_VIDEOS_ENDPOINT || '/api/thinking/videos';

const buildApiUrl = (endpoint) => {
  if (!API_BASE_URL) return endpoint;
  return `${API_BASE_URL}${endpoint}`;
};

function Scene() {
  const [script, setScript] = useState('');
  const [loadingStage, setLoadingStage] = useState('');
  const [scenes, setScenes] = useState([]);
  const [shotsByScene, setShotsByScene] = useState({});
  const [promptsByShot, setPromptsByShot] = useState({});
  const [imagesByShot, setImagesByShot] = useState({});
  const [videosByShot, setVideosByShot] = useState({});
  const [selectedSceneIds, setSelectedSceneIds] = useState([]);
  const [selectedShotIds, setSelectedShotIds] = useState([]);
  const [selectedImageShotIds, setSelectedImageShotIds] = useState([]);
  const [scenesApproved, setScenesApproved] = useState(false);
  const [shotsApproved, setShotsApproved] = useState(false);
  const [error, setError] = useState('');

  const loading = (stage) => loadingStage === stage;

  const handleGenerateScenes = async () => {
    try {
      setLoadingStage('scenes');
      setError('');
      setScenes([]);
      setShotsByScene({});
      setPromptsByShot({});
      setImagesByShot({});
      setVideosByShot({});
      setSelectedSceneIds([]);
      setSelectedShotIds([]);
      setSelectedImageShotIds([]);
      setScenesApproved(false);
      setShotsApproved(false);

      if (!script.trim()) {
        throw new Error('Please enter a script first');
      }

      const res = await fetch(buildApiUrl(SCENES_ENDPOINT), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ script }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `Request failed: ${res.status}`);
      }

      const parsedScenes = data?.result?.scenes || [];
      setScenes(parsedScenes);
    } catch (err) {
      setError(err.message || 'Something went wrong');
    } finally {
      setLoadingStage('');
    }
  };

  const toggleSelection = (value, selectedValues, setter) => {
    if (selectedValues.includes(value)) {
      setter(selectedValues.filter((v) => v !== value));
      return;
    }
    setter([...selectedValues, value]);
  };

  const generateShots = async () => {
    try {
      setLoadingStage('shots');
      setError('');
      const nextShotsByScene = { ...shotsByScene };
      const allShotIds = [];

      for (const sceneId of selectedSceneIds) {
        const sceneIndex = scenes.findIndex((scene) => scene.id === sceneId);
        const scene = scenes[sceneIndex];
        if (!scene) continue;
        const previous_scene_summary = sceneIndex > 0 ? scenes[sceneIndex - 1]?.summary : '';

        const res = await fetch(buildApiUrl(SHOTS_ENDPOINT), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ scene, previous_scene_summary }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || `Request failed: ${res.status}`);

        const shots = data?.result?.shots || [];
        nextShotsByScene[sceneId] = shots;
        shots.forEach((shot) => allShotIds.push(shot.id));
      }

      setShotsByScene(nextShotsByScene);
      setSelectedShotIds(allShotIds);
    } catch (err) {
      setError(err.message || 'Failed to generate shots');
    } finally {
      setLoadingStage('');
    }
  };

  const generatePrompts = async () => {
    try {
      setLoadingStage('prompts');
      setError('');
      const allShots = Object.values(shotsByScene).flat();
      const selectedShots = allShots.filter((shot) => selectedShotIds.includes(shot.id));
      const nextPrompts = { ...promptsByShot };

      for (const shot of selectedShots) {
        const res = await fetch(buildApiUrl(PROMPTS_ENDPOINT), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ shot }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || `Request failed: ${res.status}`);
        nextPrompts[shot.id] = data?.result?.prompt_bundle;
      }

      setPromptsByShot(nextPrompts);
    } catch (err) {
      setError(err.message || 'Failed to generate prompts');
    } finally {
      setLoadingStage('');
    }
  };

  const generateImages = async () => {
    try {
      setLoadingStage('images');
      setError('');
      const nextImages = { ...imagesByShot };

      for (const shotId of selectedShotIds) {
        const promptBundle = promptsByShot[shotId];
        const sid = String(shotId ?? '').trim();
        const ip = String(promptBundle?.image_prompt ?? '').trim();
        if (!sid || !ip) {
          setError('Each selected shot must have a non-empty shot id and image_prompt before generating images.');
          setLoadingStage('');
          return;
        }
        const res = await fetch(buildApiUrl(IMAGES_ENDPOINT), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ shot_id: sid, image_prompt: ip }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || `Request failed: ${res.status}`);
        nextImages[sid] = data?.result;
      }

      setImagesByShot(nextImages);
      setSelectedImageShotIds(Object.keys(nextImages));
    } catch (err) {
      setError(err.message || 'Failed to generate images');
    } finally {
      setLoadingStage('');
    }
  };

  const generateVideos = async () => {
    try {
      setLoadingStage('videos');
      setError('');
      const nextVideos = { ...videosByShot };

      for (const shotId of selectedImageShotIds) {
        const promptBundle = promptsByShot[shotId];
        const shot = Object.values(shotsByScene).flat().find((item) => item.id === shotId);
        if (!promptBundle?.video_prompt || !shot) continue;

        const res = await fetch(buildApiUrl(VIDEOS_ENDPOINT), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            shot_id: shotId,
            video_prompt: promptBundle.video_prompt,
            duration: shot.duration,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || `Request failed: ${res.status}`);
        nextVideos[shotId] = data?.result;
      }

      setVideosByShot(nextVideos);
    } catch (err) {
      setError(err.message || 'Failed to generate videos');
    } finally {
      setLoadingStage('');
    }
  };

  const stageCardClass = 'border border-gray-300 rounded-lg p-4 shadow-sm bg-white';

  return (
    <div className="p-4">
      <div className={stageCardClass}>
        <h2 className="font-semibold text-lg mb-2">Script</h2>
        <textarea
          value={script}
          onChange={(e) => setScript(e.target.value)}
          placeholder="Enter your script here"
          rows="8"
          className="border-2 border-gray-300 rounded-md p-3"
        />
        <button
          onClick={handleGenerateScenes}
          disabled={loading('scenes')}
          className="bg-black text-white px-4 py-2 rounded-md disabled:opacity-60"
        >
          {loading('scenes') ? 'Generating scenes...' : 'Generate Scenes'}
        </button>
      </div>

      {error && <p className="text-red-500 mt-3">{error}</p>}

      {scenes.length > 0 && (
        <div className={`mt-6 ${stageCardClass}`}>
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-lg">Scenes</h2>
            <button
              onClick={() => setScenesApproved(true)}
              className="bg-blue-600 text-white px-3 py-1 rounded-md"
            >
              Approve Scenes
            </button>
          </div>
          <p className="text-sm text-gray-600 mt-1">Select scene cards to move into shot generation.</p>
          <div className="mt-4 grid gap-4">
          {scenes.map((scene, index) => (
            <article
              key={scene.id || index}
              className={`border rounded-lg p-4 cursor-pointer ${
                selectedSceneIds.includes(scene.id) ? 'border-blue-500 bg-blue-50' : 'border-gray-300'
              }`}
              onClick={() => toggleSelection(scene.id, selectedSceneIds, setSelectedSceneIds)}
            >
              <h3 className="font-semibold text-lg">
                Scene {scene.id || index + 1}
              </h3>
              <p className="text-gray-700 mt-1">{scene.summary}</p>

              <p className="mt-2 text-sm">
                <span className="font-semibold">Location: </span>
                {scene.location}
              </p>

              <p className="mt-1 text-sm">
                <span className="font-semibold">Time: </span>
                {scene.time_of_day}
              </p>
              <p className="mt-1 text-sm">
                <span className="font-semibold">Emotion: </span>
                {scene.emotion}
              </p>
            </article>
          ))}
          </div>
        </div>
      )}

      {scenesApproved && (
        <div className={`mt-6 ${stageCardClass}`}>
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-lg">Shots</h2>
            <button
              onClick={generateShots}
              disabled={!selectedSceneIds.length || loading('shots')}
              className="bg-black text-white px-3 py-1 rounded-md disabled:opacity-60"
            >
              {loading('shots') ? 'Generating shots...' : 'Generate Shots'}
            </button>
          </div>
          {Object.values(shotsByScene).flat().length > 0 && (
            <>
              <button
                onClick={() => setShotsApproved(true)}
                className="mt-3 bg-blue-600 text-white px-3 py-1 rounded-md"
              >
                Approve Shots
              </button>
              <div className="mt-4 grid gap-4">
                {Object.values(shotsByScene)
                  .flat()
                  .map((shot) => (
                    <article
                      key={shot.id}
                      className={`border rounded-lg p-4 cursor-pointer ${
                        selectedShotIds.includes(shot.id) ? 'border-blue-500 bg-blue-50' : 'border-gray-300'
                      }`}
                      onClick={() => toggleSelection(shot.id, selectedShotIds, setSelectedShotIds)}
                    >
                      <h3 className="font-semibold">{shot.id}</h3>
                      <p className="text-sm mt-1">{shot.visual}</p>
                      <p className="text-xs text-gray-600 mt-1">
                        {shot.duration}s | {shot.camera_framing} | {shot.camera_motion}
                      </p>
                    </article>
                  ))}
              </div>
            </>
          )}
        </div>
      )}

      {shotsApproved && (
        <div className={`mt-6 ${stageCardClass}`}>
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-lg">Prompts</h2>
            <button
              onClick={generatePrompts}
              disabled={!selectedShotIds.length || loading('prompts')}
              className="bg-black text-white px-3 py-1 rounded-md disabled:opacity-60"
            >
              {loading('prompts') ? 'Generating prompts...' : 'Generate Prompts'}
            </button>
          </div>
          <div className="mt-4 grid gap-4">
            {Object.entries(promptsByShot).map(([shotId, prompt]) => (
              <article key={shotId} className="border border-gray-300 rounded-lg p-4">
                <h3 className="font-semibold">{shotId}</h3>
                <p className="text-sm mt-2"><span className="font-semibold">Image:</span> {prompt.image_prompt}</p>
                <p className="text-sm mt-2"><span className="font-semibold">Video:</span> {prompt.video_prompt}</p>
              </article>
            ))}
          </div>
        </div>
      )}

      {Object.keys(promptsByShot).length > 0 && (
        <div className={`mt-6 ${stageCardClass}`}>
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-lg">Images</h2>
            <button
              onClick={generateImages}
              disabled={!selectedShotIds.length || loading('images')}
              className="bg-black text-white px-3 py-1 rounded-md disabled:opacity-60"
            >
              {loading('images') ? 'Generating images...' : 'Generate Images'}
            </button>
          </div>
          <div className="mt-4 grid gap-4">
            {Object.entries(imagesByShot).map(([shotId, image]) => (
              <article
                key={shotId}
                className={`border rounded-lg p-4 cursor-pointer ${
                  selectedImageShotIds.includes(shotId) ? 'border-blue-500 bg-blue-50' : 'border-gray-300'
                }`}
                onClick={() => toggleSelection(shotId, selectedImageShotIds, setSelectedImageShotIds)}
              >
                <h3 className="font-semibold">{shotId}</h3>
                {image?.image_url && (
                  <img src={image.image_url} alt={`shot ${shotId}`} className="mt-2 rounded-md max-h-60 object-contain" />
                )}
              </article>
            ))}
          </div>
        </div>
      )}

      {selectedImageShotIds.length > 0 && (
        <div className={`mt-6 ${stageCardClass}`}>
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-lg">Videos</h2>
            <button
              onClick={generateVideos}
              disabled={loading('videos')}
              className="bg-black text-white px-3 py-1 rounded-md disabled:opacity-60"
            >
              {loading('videos') ? 'Generating videos...' : 'Generate Videos'}
            </button>
          </div>
          <div className="mt-4 grid gap-4">
            {Object.entries(videosByShot).map(([shotId, video]) => (
              <article key={shotId} className="border border-gray-300 rounded-lg p-4">
                <h3 className="font-semibold">{shotId}</h3>
                {video?.video_url && <video controls className="mt-2 w-full max-w-xl" src={video.video_url} />}
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default Scene;