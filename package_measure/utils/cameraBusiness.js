// threejs库
const { createScopedThreejs } = require('threejs-miniprogram');
// 加载gltf库
const { registerGLTFLoader } = require('../../utils/gltf-loader.js');
// 相机每帧图像作为threejs场景的背景图
const webglBusiness = require('./webglBusiness.js')
// 绘制线条的工具
const { TubePainter } = require('./tubePainter.js')
// 近截面
const NEAR = 0.001
// 远截面
const FAR = 1000
// 相机、场景、渲染器
var camera, scene, renderer;
// 画布对象
var canvas;
// var touchX, touchY;
// threejs对象
var THREE;
// 自定义的3D模型
var mainModel;
// AR会话
var session;
// 光标模型、跟踪时间的对象
var reticle, clock;
// 保存3D模型的动画
var mixers = [];
// 绘制线条的工具
var painter;
// 是否开始绘制线条
var isStartPaint = false;
// 最近点击光标的位置
var lastPoint;
// 设备像素比例
var devicePixelRatio;
// 光标模型的默认缩放大小
const modelScale = 0.1;
// 保存绘制的点模型（起点/终点的圆柱）
var pointModels = [];

// 饮料柜模型相关变量
var drinkCabinetModel = null; // 存储饮料柜模型，用于销毁和更新
const CABINET_SCALE = 0.5; // 饮料柜模型缩放（适配AR坐标系）

// 存储2D图片Plane对象（方便销毁）
var imagePlane = null;
var measurementOriginMarker = null;

// 测量原点与各轴测量端点（length/width/height）
var measurementOrigin = null; // THREE.Vector3
var measuredEndpoints = {
    length: null, // endpoint for length (varying x)
    width: null,  // endpoint for width (varying z)
    height: null  // endpoint for height (varying y)
};

// 修改：创建AR的坐标系
function initWorldTrack(model) {
    if (!session) {
        console.log('The VKSession is not created.')
        return
    }

    wx.showLoading({
        title: '探索平面...',
    });

    session.on('addAnchors', anchors => {
        // 发现新的平面
        wx.hideLoading();

        if (!reticle) {
            if (anchors && anchors.length > 0) {
                const anchor = anchors[0]

                model.matrixAutoUpdate = true
                // 将hitTest返回的transform，变换到3D模型的姿态。
                model.matrix.fromArray(anchor.transform)
                // 将矩阵分解到平移position、旋转quaternion，但不修改缩放scale。
                model.matrix.decompose(model.position, model.quaternion, new THREE.Vector3())
                reticle = model
                // 添加模型到场景
                scene.add(model)
            }
        }
    })

    session.on('updateAnchors', anchors => {
        // 因为场景中camera的姿态在自动更新，所以不需要手动更新模型model的姿态。
    })

    session.on('removeAnchors', anchors => {
        // 当平面跟踪丢失时
    })

}

// 加载3D模型
function loadModelGLB(modelUrl, callback) {

    var loader = new THREE.GLTFLoader();
    wx.showLoading({
        title: '模型加载中...',
    });
    loader.load(modelUrl,
        function (gltf) {
            console.log('loadModelGLB', 'success');
            wx.hideLoading();
            var model = gltf.scene;
            model.scale.set(modelScale, modelScale, modelScale)

            var animations = gltf.animations;

            if (callback) {
                callback(model, animations)
            }
        },
        null,
        function (error) {
            console.log('loadModelGLB', error);
            wx.hideLoading();
            wx.showToast({
                title: '模型加载失败.',
                icon: 'none',
                duration: 3000,
            });
        });
}

// 判断是否绘制了测距线条
function hasRulerLine() {
    return measuredEndpoints.length !== null && measuredEndpoints.height !== null && measuredEndpoints.width !== null;
}

// 更新光标模型的位置
function updateReticle() {
    if (!reticle) {
        return
    }

    const hitTestRes = session.hitTest(0.5, 0.5)

    if (hitTestRes && hitTestRes.length) {
        reticle.matrixAutoUpdate = true
        reticle.matrix.fromArray(hitTestRes[0].transform)
        // 将矩阵分解到平移position、旋转quaternion、缩放scale。
        reticle.matrix.decompose(reticle.position, reticle.quaternion, new THREE.Vector3())
        reticle.visible = true
    } else {
        reticle.visible = false
    }
}

// 在threejs的每帧渲染中，使用AR相机更新threejs相机的变换。
function render(frame) {
    // 更新threejs场景的背景
    webglBusiness.renderGL(frame)
    // 更新光标模型的姿态
    updateReticle()
    // 从ar每帧图像获取ar相机对象
    const ar_camera = frame.camera

    if (ar_camera) {
        // 更新three.js相机对象的视图矩阵
        camera.matrixAutoUpdate = false
        camera.matrixWorldInverse.fromArray(ar_camera.viewMatrix)
        camera.matrixWorld.getInverse(camera.matrixWorldInverse)

        // 更新three.js相机对象的投影矩阵
        const projectionMatrix = ar_camera.getProjectionMatrix(NEAR, FAR)
        camera.projectionMatrix.fromArray(projectionMatrix)
        camera.projectionMatrixInverse.getInverse(camera.projectionMatrix)
    }

    renderer.autoClearColor = false
    // 这个是three.js相机对象
    renderer.render(scene, camera)
    // 保留模型的正面和背面
    renderer.state.setCullFace(THREE.CullFaceNone)
}

// 创建threejs场景
function initTHREE() {
    THREE = createScopedThreejs(canvas)
    console.log('initTHREE')
    registerGLTFLoader(THREE)

    // 相机
    camera = new THREE.Camera()
    // 场景
    scene = new THREE.Scene()

    // 半球光
    const light1 = new THREE.HemisphereLight(0xffffff, 0x444444)
    light1.position.set(0, 0.2, 0)
    scene.add(light1)

    // 平行光
    const light2 = new THREE.DirectionalLight(0xffffff)
    light2.position.set(0, 0.2, 0.1)
    scene.add(light2)

    // 绘制线条的辅助工具
    painter = new TubePainter(THREE);
    painter.setSize(0.2);
    painter.mesh.material.side = THREE.DoubleSide;
    scene.add(painter.mesh);

    // 渲染层
    renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true
    })

    // gamma色彩空间校正，以适应人眼对亮度的感觉。
    renderer.gammaOutput = true
    renderer.gammaFactor = 2.2

    // 时间跟踪器用作3D模型动画的更新
    clock = new THREE.Clock()
}

// 调整画布的大小
function calcCanvasSize() {
    console.log('calcCanvasSize')

    const info = wx.getSystemInfoSync()
    devicePixelRatio = info.pixelRatio
    const width = info.windowWidth
    const height = info.windowHeight
    /* 官方示例的代码
    canvas.width = width * devicePixelRatio / 2
    canvas.height = height * devicePixelRatio / 2
    */
    renderer.setPixelRatio(devicePixelRatio);
    renderer.setSize(width, height);
}

// 启动AR会话
function initEnvironment(canvasDom) {
    console.log('initEnvironment')
    // 画布组件的对象
    canvas = canvasDom
    // 创建threejs场景
    initTHREE()
    // 创建AR会话
    session = wx.createVKSession({
        track: {
            // mode参数
            // 1表示检测水平平面
            // 2表示检测垂直平面
            // 3表示检测水平和垂直平面
            plane: { mode: 3 },
        },
        // 新增version参数
        version: 'v2',
    })
    // 开始AR会话
    session.start(err => {
        if (err) {
            console.log('session.start', err)
            return
        }
        console.log('session.start', 'ok')

        // 监视小程序窗口变化
        session.on('resize', function () {
            console.log('session on resize')
            calcCanvasSize()
        })

        // 设置画布的大小
        calcCanvasSize()

        // 初始化webgl的背景
        webglBusiness.initGL(renderer)

        // 每帧渲染
        const onFrame = function (timestamp) {
            if (!session) {
                return
            }
            // 从AR会话获取每帧图像
            const frame = session.getVKFrame(canvas.width, canvas.height)
            if (frame) {
                // threejs渲染过程
                render(frame)
            }
            session.requestAnimationFrame(onFrame)
        }
        session.requestAnimationFrame(onFrame)
    })
}

// 保存光标模型
function setReticle(model) {
    reticle = model
}

function addPoint(color) {
    const geometry = new THREE.CylinderGeometry(0.003, 0.003, 0.003, 32);
    const material = new THREE.MeshBasicMaterial({ color: color });
    const cylinder = new THREE.Mesh(geometry, material);
    addModelByReticle(cylinder, reticle, true)
    // 将点模型存入数组，方便后续清除
    pointModels.push(cylinder);
}

// 清除所有绘制的线条和点模型
function clearPaint() {
    // 1. 清空线条（重置painter的路径）
    if (painter) {
        painter.clear(); // 替换原有的painter.paths = []
    }

    // 2. 移除并销毁所有点模型（起点/终点的圆柱）
    if (pointModels.length > 0) {
        pointModels.forEach(point => {
            // 从场景移除点模型
            if (scene && scene.remove) {
                scene.remove(point);
            }
            // 销毁几何体和材质，释放内存（避免内存泄漏）
            if (point.geometry) point.geometry.dispose();
            if (point.material) point.material.dispose();
        });
        pointModels = []; // 清空数组
    }

    // 销毁2D图片Plane
    if (imagePlane) {
        scene.remove(imagePlane);
        imagePlane.geometry?.dispose();
        imagePlane.material?.dispose();
        imagePlane = null;
    }

    // 清除线条时销毁饮料柜模型
    if (drinkCabinetModel) {
        scene.remove(drinkCabinetModel);
        drinkCabinetModel.geometry?.dispose();
        drinkCabinetModel.material?.dispose();
        drinkCabinetModel = null;
    }

    // 清空测量数据
    if (measurementOrigin) {
        measuredEndpoints.length = null;
        measuredEndpoints.width = null;
        measuredEndpoints.height = null;
        measurementOrigin = null;
    }

    // 3. 重置绘制状态
    lastPoint = null;
}

// 在光标的位置放置3D模型
function setRuler(callback) {
    if (!reticle || !painter) {
        return
    }

    if (!isStartPaint) {
        clearPaint();
    }

    const currentPoint = reticle.position
    if (!isStartPaint) {
        // 测量开始
        isStartPaint = true
        // 测量开始时，移动到点击光标的位置
        painter.moveTo(currentPoint)
        // 开始点
        addPoint(0x66cc00)
    } else {
        // 测量结束
        isStartPaint = false
        // 测量过程中，绘制线条
        painter.lineTo(currentPoint)
        painter.update()
        // 结束点
        addPoint(0xff3300)

        if (lastPoint) {
            if (callback) {
                // 测量的距离
                var distance = currentPoint.distanceTo(lastPoint)
                distance = Math.round(distance * 100)
                callback(distance)
            }
        }

    }

    // 保存最近点击光标的位置
    lastPoint = currentPoint.clone()
}

// 在光标的位置放置3D模型
// model:3D模型对象 
// copyModel：被复制的3D模型对象 
// isAddModel:是否将3D模型加入到threejs场景
function addModelByReticle(model, copyModel, isAddModel) {
    model.matrixAutoUpdate = true
    model.position.copy(copyModel.position)
    model.rotation.copy(copyModel.rotation)
    console.log('addModelByReticle', copyModel.position)
    if (isAddModel) {
        scene.add(model)
    }
}

// 将对象回收
function dispose() {
    if (renderer) {
        renderer.dispose()
        renderer = null
    }
    if (scene) {
        scene.dispose()
        scene = null
    }
    if (camera) {
        camera = null
    }
    if (mainModel) {
        mainModel = null
    }

    if (mixers) {
        mixers.forEach(function (mixer) {
            mixer.uncacheRoot(mixer.getRoot())
        })
        mixers = []
    }
    if (clock) {
        clock = null
    }
    if (THREE) {
        THREE = null
    }

    if (canvas) {
        canvas = null
    }
    if (session) {
        session = null
    }
    if (reticle) {
        reticle = null
    }
    if (painter) {
        painter = null
    }
    // 销毁图片Plane
    if (imagePlane) {
        imagePlane.geometry?.dispose();
        imagePlane.material?.dispose();
        imagePlane = null;
    }
    if (lastPoint) {
        lastPoint = null
    }

    // 销毁饮料柜模型
    if (drinkCabinetModel) {
        drinkCabinetModel.geometry?.dispose();
        drinkCabinetModel.material?.dispose();
        drinkCabinetModel = null;
    }

    webglBusiness.dispose()
}

// 在任意位置创建一个小圆柱标记点，并加入 pointModels（会先清除旧点）
function _clearPointModels() {
    if (pointModels && pointModels.length > 0) {
        pointModels.forEach(pt => {
            try { scene.remove(pt); } catch (e) {}
            try { pt.geometry?.dispose(); } catch (e) {}
            try { pt.material?.dispose(); } catch (e) {}
        });
    }
    pointModels = [];
}

function _createPointMarker(position, color = 0xff0000) {
    const geometry = new THREE.CylinderGeometry(0.003, 0.003, 0.003, 16);
    const material = new THREE.MeshBasicMaterial({ color: color });
    const cylinder = new THREE.Mesh(geometry, material);
    cylinder.position.copy(position);
    scene.add(cylinder);
    pointModels.push(cylinder);
}

// Helper: 重绘所有已测轴（基于 measurementOrigin 与 measuredEndpoints）
// 会清空 painter 路径并根据 measuredEndpoints 逐条绘制
function _rebuildMeasuredLines() {
    if (!measurementOrigin) return;
    // 清空 painter 路径
    painter.clear();
    // 绘制每个已经测量的轴
    const axes = ['length', 'width', 'height'];
    axes.forEach(axis => {
        const ep = measuredEndpoints[axis];
        if (ep) {
            painter.moveTo(measurementOrigin);
            painter.lineTo(ep);
        }
    });
    painter.update();

    // 重建标记点： origin + endpoints
    _clearPointModels();
    _createPointMarker(measurementOrigin, 0x66cc00); // origin green
    if (measuredEndpoints.length) _createPointMarker(measuredEndpoints.length, 0xff3300); // length red
    if (measuredEndpoints.width) _createPointMarker(measuredEndpoints.width, 0x0066ff); // width blue
    if (measuredEndpoints.height) _createPointMarker(measuredEndpoints.height, 0xffcc00); // height yellow
}

// 程序化测量函数：type = 'length'|'width'|'height'，回调接收 distance(cm)
function setRulerByType(type, callback) {
    if (!measurementOrigin) {
        wx.showToast({ title: '请先设置测量原点', icon: 'none', duration: 2000 });
        return;
    }
    if (!reticle) {
        wx.showToast({ title: '未找到光标，请先定位光标', icon: 'none', duration: 2000 });
        return;
    }

    // 计算端点（将 reticle 投影到相应轴）
    const origin = measurementOrigin.clone();
    const rp = reticle.position;
    let endPoint = origin.clone();

    // length -> 沿 X 方向（变化 x，y 保持 origin.y，z 保持 origin.z）
    // width  -> 沿 Z 方向（变化 z，x 保持 origin.x，y 保持 origin.y）
    // height -> 沿 Y 方向（变化 y，x,z 保持 origin.x/origin.z）
    const t = (type || '').toLowerCase();
    if (t === 'length' || t === 'l') {
        endPoint.set(rp.x, origin.y, rp.z);
        measuredEndpoints.length = endPoint.clone();
    } else if (t === 'width' || t === 'w') {
        endPoint.set(rp.x, origin.y, rp.z);
        measuredEndpoints.width = endPoint.clone();
    } else if (t === 'height' || t === 'h') {
        endPoint.set(origin.x, rp.y, origin.z);
        measuredEndpoints.height = endPoint.clone();
    } else {
        wx.showToast({ title: '测量类型错误，请使用 length/width/height', icon: 'none', duration: 2000 });
        return;
    }

    // 绘制线条与点
    painter.moveTo(origin);
    painter.lineTo(endPoint);
    painter.update();

    // 重新构建所有已测线（不会移除其它轴的数据）
    _rebuildMeasuredLines();

    // 计算距离并回调（单位：厘米，保留之前的行为）
    const distanceMeters = origin.distanceTo(endPoint);
    const distance = Math.round(distanceMeters * 100);
    if (callback && typeof callback === 'function') {
        callback(distance);
    }

    // 立即渲染一次（AR 主循环也会持续渲染）
    try { renderer.render(scene, camera); } catch (e) { console.warn('[setRulerByType] render failed', e); }
}

// 新：设置测量原点（可传 THREE.Vector3 或有 x,y,z 的对象）
function setMeasurementOrigin(point) {
    if (measurementOriginMarker) {
        try { scene.remove(measurementOriginMarker); } catch (e) {}
        try { measurementOriginMarker.geometry?.dispose(); } catch (e) {}
        try { measurementOriginMarker.material?.dispose(); } catch (e) {}
        measurementOriginMarker = null;
    }
    clearPaint();

    if (!point) {
        measurementOrigin = null;
        return;
    }
    if (point.isVector3) {
        measurementOrigin = point.clone();
    } else {
        measurementOrigin = new THREE.Vector3(point.x, point.y, point.z);
    }

    try {
        const radius = 0.006; // 6mm radius marker
        const height = 0.012; // 12mm tall
        const geo = new THREE.CylinderGeometry(radius, radius, height, 16);
        const mat = new THREE.MeshBasicMaterial({ color: 0x00ff00 });
        measurementOriginMarker = new THREE.Mesh(geo, mat);
        // position marker such that base sits on the ground (optional) by offsetting half height
        measurementOriginMarker.position.copy(measurementOrigin);
        // if you'd like the marker base on the plane (y aligned), uncomment:
        // measurementOriginMarker.position.y = measurementOrigin.y + height / 2;
        scene.add(measurementOriginMarker);
    } catch (e) {
        console.warn('[measurement] failed to create origin marker', e);
        measurementOriginMarker = null;
    }

    console.log('[measurement] origin set to', measurementOrigin);
}

// 新：将测量原点设置为当前 reticle（若可用）
function setMeasurementOriginFromReticle() {
    if (!reticle) {
        wx.showToast({ title: '未找到光标，请先定位光标', icon: 'none' });
        return;
    }
    setMeasurementOrigin(reticle.position);
    wx.showToast({ title: '测量原点已设置', icon: 'success', duration: 1000 });
}

function loadImageUrl(url, imgWidth, imgHeight) {
    return new Promise((resolve, reject) => {
        wx.downloadFile({
            url,
            success(downloadRes) {
                console.log('[loadImageUrl] downloadFile res:', downloadRes);
                if (downloadRes.statusCode !== 200) {
                    reject(new Error('downloadFile statusCode=' + downloadRes.statusCode));
                    return;
                }
                const tempPath = downloadRes.tempFilePath;
                // 读取文件为 base64
                const fs = wx.getFileSystemManager();
                fs.readFile({
                    filePath: tempPath,
                    encoding: 'base64',
                    success(readRes) {
                        // 尝试推断 mime 类型（若不能准确识别可按实际情况改）
                        let mime = 'image/png';
                        const lower = url.toLowerCase();
                        if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) mime = 'image/jpeg';
                        else if (lower.endsWith('.gif')) mime = 'image/gif';
                        else if (lower.endsWith('.webp')) mime = 'image/webp';

                        const dataUrl = `data:${mime};base64,${readRes.data}`;
                        // 确保 THREE.TextureLoader 可用
                        if (!THREE.TextureLoader) {
                            reject(new Error('THREE.TextureLoader is not available in this build of three.'));
                            return;
                        }

                        const loader = new THREE.TextureLoader();
                        // loader 在小程序里依赖 adapter 支持 dataURL -> image 解码
                        loader.load(
                            dataUrl,
                            (texture) => {
                                // 常用兼容设置
                                texture.flipY = true; // 根据适配层/渲染器尝试 true/false
                                texture.wrapS = THREE.ClampToEdgeWrapping;
                                texture.wrapT = THREE.ClampToEdgeWrapping;
                                texture.magFilter = THREE.LinearFilter;
                                texture.minFilter = THREE.LinearFilter;
                                texture.generateMipmaps = false;
                                texture.needsUpdate = true;

                                // 尝试获取宽高（TextureLoader 创建的 texture.image 里应有实际像素尺寸）
                                const iw = (texture.image && texture.image.width) || imgWidth || 0;
                                const ih = (texture.image && texture.image.height) || imgHeight || 0;
                                console.log('[loadImageUrl] texture loaded, size:', iw, ih);

                                resolve(texture);
                            },
                            // onProgress (某些环境可能不会被调用)
                            undefined,
                            (err) => {
                                console.error('[loadImageUrl] TextureLoader failed:', err);
                                reject(err);
                            }
                        );
                    },
                    fail(err) {
                        console.error('[loadImageUrl] readFile failed:', err);
                        reject(err);
                    }
                });
            },
            fail(err) {
                console.error('[loadImageUrl] downloadFile failed:', err);
                reject(err);
            }
        });
    });
}

// 在测量的长方形中添加居中的2D图片（精准对齐宽高线条）
function add2DImageToRectangle(imageUrl, imgWidth, imgHeight) {
    // 1. 校验前置条件：必须先完成测距线条绘制
    if (!hasRulerLine()) {
        wx.showToast({
            title: '请先绘制测距线条',
            icon: 'none',
            duration: 2000
        });
        return;
    }

    // 2. 销毁旧的图片Plane（避免重复添加）
    if (imagePlane) {
        scene.remove(imagePlane);
        imagePlane.geometry?.dispose();
        imagePlane.material?.dispose();
        imagePlane = null;
    }

    // 3. 获取测距线条的起点/终点，计算核心参数
    const startPoint = pointModels[0].position; // 线条起点
    const endPoint = pointModels[1].position;   // 线条终点
    // 计算线条中心点（与图片中心点重合）
    const centerPoint = new THREE.Vector3();
    centerPoint.lerpVectors(startPoint, endPoint, 0.5);
    // 计算线条方向（用于图片底部平行线条）
    const lineDirection = new THREE.Vector3();
    lineDirection.subVectors(endPoint, startPoint).normalize();

    loadImageUrl(imageUrl).then((texture) => {
        // 使用传入的世界单位优先，否则按像素比例（像素/1000）作为默认缩放
        const iw = texture.image && texture.image.width;
        const ih = texture.image && texture.image.height;
        const planeW = imgWidth || (iw ? iw / 1000 : 0.2);
        const planeH = imgHeight || (ih ? ih / 1000 : 0.2);

        const geometry = new THREE.PlaneGeometry(planeW, planeH);
        // 材质设置（支持透明、双面可见）
        const material = new THREE.MeshBasicMaterial({
            map: texture,
            transparent: true,
            side: THREE.DoubleSide
        });
        // 强制更新材质和贴图
        material.map = texture;
        material.needsUpdate = true;
        texture.needsUpdate = true;
        // 创建图片Mesh对象
        imagePlane = new THREE.Mesh(geometry, material);

        // ========== 图片位置/旋转设置 ==========
        // ① 中心点与线条中心点完全重合
        imagePlane.position.copy(centerPoint);
        // ② 使图片与线条平行（绕 Y 轴）
        imagePlane.rotation.y = Math.atan2(lineDirection.z, -lineDirection.x);
        // ③ 把图片沿 mesh 的“上方向”（world-space up）上移半个高度，使底边与线条重合。
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(imagePlane.quaternion);
        // 若线条本身有高度偏移（例如线略高于地面），可在这里增加微小偏差 offsetEps
        const offsetEps = 0.001; // 1mm，可按需调整
        imagePlane.position.add(up.multiplyScalar(planeH / 2 + offsetEps));

        // 添加到场景
        scene.add(imagePlane);

        wx.showToast({
            title: '图片放置完成',
            icon: 'success',
            duration: 2000
        });

        // === 监测：若出现“先显示一帧然后变黑”的情况，自动做短期检测并尝试修复 ===
        // 检查若干帧内 material.map 是否仍然存在，若第二帧变黑则尝试切换 flipY 并刷新
        let checkCount = 0;
        const maxChecks = 2;
        const doCheck = () => {
            checkCount++;
            // 打印当前状态，便于你���日志贴回给我
            console.log(`[add2DImageToRectangle] frame-check ${checkCount}: imagePlane && material.map?`, !!(imagePlane && imagePlane.material && imagePlane.material.map));

            // 第2帧时尝试修复（toggle flipY）——常见适配器问题
            if (checkCount === 2) {
                try {
                    if (texture) {
                        // texture.flipY = !texture.flipY;
                        texture.needsUpdate = true;
                        if (imagePlane && imagePlane.material) imagePlane.material.needsUpdate = true;
                        console.log('[add2DImageToRectangle] toggled texture.flipY =>', texture.flipY);
                        // 再渲染一次观察变化
                        try { renderer.render(scene, camera); } catch (e) { console.warn(e); }
                    }
                } catch (e) {
                    console.warn('[add2DImageToRectangle] flipY toggle failed', e);
                }
            }

            // 若 material.map 被意外清空，记录并尝试恢复引用
            if (imagePlane && imagePlane.material && !imagePlane.material.map && texture) {
                console.warn('[add2DImageToRectangle] material.map is missing on frame', checkCount, '-> restoring texture');
                imagePlane.material.map = texture;
                imagePlane.material.needsUpdate = true;
                texture.needsUpdate = true;
                try { renderer.render(scene, camera); } catch (e) { console.warn(e); }
            }

            if (checkCount < maxChecks) {
                // 优先使用 canvas.requestAnimationFrame（若可用），否则退回 setTimeout
                if (typeof canvas !== 'undefined' && canvas && typeof canvas.requestAnimationFrame === 'function') {
                    canvas.requestAnimationFrame(doCheck);
                } else {
                    setTimeout(doCheck, 16);
                }
            } else {
                console.log('[add2DImageToRectangle] frame checks completed');
            }
        };

        // 启动短期检查
        if (typeof canvas !== 'undefined' && canvas && typeof canvas.requestAnimationFrame === 'function') {
            canvas.requestAnimationFrame(doCheck);
        } else {
            setTimeout(doCheck, 16);
        }
    }).catch((err) => {
        console.error('加载失败:', err);
        wx.hideLoading();
        wx.showToast({
            title: '图片加载失败',
            icon: 'none',
            duration: 3000
        });
    });
}

// 加载并放置饮料柜模型
function loadAndPlaceDrinkCabinet(cabinetModelUrl) {
    // 1. 判断是否有测距线条，无则提示
    if (!hasRulerLine()) {
        wx.showToast({
            title: '请先绘制测距线条',
            icon: 'none',
            duration: 2000
        });
        return;
    }

    // 2. 销毁旧的饮料柜模型（避免重复加载）
    if (drinkCabinetModel) {
        scene.remove(drinkCabinetModel);
        drinkCabinetModel.geometry?.dispose();
        drinkCabinetModel.material?.dispose();
        drinkCabinetModel = null;
    }

    // 3. 加载饮料柜模型
    loadModelGLB(cabinetModelUrl, function (model) {
        // 适配饮料柜缩放（覆盖原有modelScale）
        model.scale.set(CABINET_SCALE, CABINET_SCALE, CABINET_SCALE);

        // 4. 获取测距线条的起点、终点
        const startPoint = pointModels[0].position; // 绿色起点
        const endPoint = pointModels[1].position;   // 红色终点

        // 5. 计算线条中点（模型放置位置）
        const centerPoint = new THREE.Vector3();
        centerPoint.lerpVectors(startPoint, endPoint, 0.5); // 线性插值取中点

        // 6. 计算线条方向，让模型正面与线条平行
        const lineDirection = new THREE.Vector3();
        lineDirection.subVectors(endPoint, startPoint).normalize(); // 线条方向向量

        // ========== 计算线条的垂直方向（指向线条后方） ==========
        // 顺时针旋转90度，得到垂直于线条且指向后方的向量（保证模型在“线条正后方”）
        const backDirection = new THREE.Vector3(-lineDirection.z, 0, lineDirection.x).normalize().multiplyScalar(-1);
        // const backDirection = new THREE.Vector3(0, 0, 0).normalize();

        // ========== 计算模型包围盒（获取实际尺寸，避免偏移过大/过小） ==========
        const box = new THREE.Box3().setFromObject(model); // 模型包围盒
        const boxSize = new THREE.Vector3();
        box.getSize(boxSize); // 获取模型尺寸：x=宽，y=高，z=深
        // 模型深度（沿backDirection方向的尺寸），取一半作为偏移量（让模型正面紧贴线条）
        const offsetDistance = boxSize.z / 2;

        // ========== 调整位置：线条中点 + 后方垂直方向偏移 ==========
        // 最终位置 = 线条中点 + 后方方向 * 偏移距离（保证在线条正后方、水平居中）
        const finalPosition = centerPoint.clone().add(backDirection.multiplyScalar(offsetDistance));

        // 7. 设置模型位置和旋转（紧贴线条、水平居中、平行）
        model.position.copy(finalPosition); // 改用调整后的最终位置
        model.rotation.copy(new THREE.Euler(0, Math.atan2(lineDirection.x, lineDirection.z), 0)); // 保持正面与线条平行

        // 8. 添加到场景并存储
        scene.add(model);
        drinkCabinetModel = model;

        wx.showToast({
            title: '饮料柜模型加载完成',
            icon: 'success',
            duration: 2000
        });
    });
}

module.exports = {
    loadModelGLB,
    render,
    initWorldTrack,
    initEnvironment,
    initTHREE,
    addModelByReticle,
    setReticle,
    setRuler,
    setRulerByType,
    dispose,
    clearPaint,
    hasRulerLine, // 判断是否有测距线条
    loadAndPlaceDrinkCabinet, // 加载并放置饮料柜
    add2DImageToRectangle, // 添加2D图片到测量的长方形中
    setMeasurementOriginFromReticle, // 设置测量原点
}
