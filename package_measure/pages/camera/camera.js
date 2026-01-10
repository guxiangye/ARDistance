const cameraBusiness = require('../../utils/cameraBusiness.js')
// 画布id
const canvasId = 'canvas1';
// 光标模型
const reticleUrl = 'https://m.sanyue.red/demo/gltf/reticle.glb';
// 饮料柜模型URL
// const drinkCabinetUrl = 'https://m.sanyue.red/demo/gltf/reticle.glb'; 
const drinkCabinetUrl = '/assets/model/beverages_refrigerator.glb'; 
// const drinkCabinetUrl = 'https://m.sanyue.red/demo/gltf/robot.glb';

Page({
  data: {
    measureResultLength: 0,
    measureResultWidth: 0,
    measureResultHeight: 0,
  },
  onReady() {
    console.log('onReady')

    // 获取小程序右上角胶囊按钮的坐标，用作自定义导航栏。
    const menuButton = wx.getMenuButtonBoundingClientRect()
    this.setData({
      // 胶囊按钮与手机屏幕顶端的间距
      menuButtonTop: menuButton.top,
      // 胶囊按钮的高度
      menuButtonHeight: menuButton.height,
    })

    // 获取画布组件
    wx.createSelectorQuery()
      .select('#' + canvasId)
      .node()
      .exec(res => {
        const canvas = res[0].node
        // 启动AR会话
        cameraBusiness.initEnvironment(canvas)
        // 加载3D模型
        cameraBusiness.loadModelGLB(reticleUrl, function (model) {
          // 创建AR的坐标系
          cameraBusiness.initWorldTrack(model)
        })
      })
  },
  onUnload() {
    console.log('onUnload')
    // 将对象回收
    cameraBusiness.dispose()
  },
  bindtouchend_callback1(event) {
    var _that = this;
    console.log('bindtouchend_callback1-length')
    // 根据点击光标的位置，绘制线条。
    cameraBusiness.setRulerByType('length', function (distance) {
      _that.setData({ 
        measureResultLength: distance,
      })
    })
  },
  bindtouchend_callback2(event) {
    var _that = this;
    console.log('bindtouchend_callback2-width')
    // 根据点击光标的位置，绘制线条。
    cameraBusiness.setRulerByType('width', function (distance) {
      _that.setData({ 
        measureResultWidth: distance,
      })
    })
  },
  bindtouchend_callback3(event) {
    var _that = this;
    console.log('bindtouchend_callback3-height')
    // 根据点击光标的位置，绘制线条。
    cameraBusiness.setRulerByType('height', function (distance) {
      _that.setData({ 
        measureResultHeight: distance,
      })
    })
  },
  // 后退按钮的点击事件
  backBtn_callback() {
    wx.navigateBack()
  },
  // 新增：加载饮料柜模型的按钮点击事件
  handleLoadDrinkCabinet() {
    // 调用cameraBusiness的方法加载饮料柜
    cameraBusiness.loadAndPlaceDrinkCabinet(drinkCabinetUrl);
  },
  // 新增：加载饮料柜模型的按钮点击事件
  add2DImageToRectangle() {
    // 调用cameraBusiness的方法加载饮料柜
    cameraBusiness.add2DImageToRectangle('https://a2-sfa.oss-cn-shanghai.aliyuncs.com/img/3.jpg', 0.5, 0.5);
  },
  // 设置测量原点
  setMeasurementOriginFromReticle() {
    cameraBusiness.setMeasurementOriginFromReticle();
  },
});
