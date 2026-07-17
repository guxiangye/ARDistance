Page({
  data: {
    cameraPermission: '未授权',
    albumPermission: '未授权',
    locationPermission: '未授权',
  },

  onLoad() {
    this.checkPermissions();
  },

  onShow() {
    this.checkPermissions();
  },

  // 检查所有权限状态
  checkPermissions() {
    // 检查相机权限
    wx.getSetting({
      success: (res) => {
        const cameraAuth = res.authSetting['scope.camera'];
        const albumAuth = res.authSetting['scope.writePhotosAlbum'];
        const locationAuth = res.authSetting['scope.userLocation'];

        this.setData({
          cameraPermission: cameraAuth === true ? '已授权' : (cameraAuth === false ? '已拒绝' : '未授权'),
          albumPermission: albumAuth === true ? '已授权' : (albumAuth === false ? '已拒绝' : '未授权'),
          locationPermission: locationAuth === true ? '已授权' : (locationAuth === false ? '已拒绝' : '未授权'),
        });
      }
    });
  },

  // 相机权限
  onCameraAuth() {
    wx.openSetting({
      success: (res) => {
        if (res.authSetting['scope.camera']) {
          wx.showToast({
            title: '相机权限已开启',
            icon: 'success'
          });
        }
        this.checkPermissions();
      }
    });
  },

  // 相册权限
  onAlbumAuth() {
    wx.openSetting({
      success: (res) => {
        if (res.authSetting['scope.writePhotosAlbum']) {
          wx.showToast({
            title: '相册权限已开启',
            icon: 'success'
          });
        }
        this.checkPermissions();
      }
    });
  },

  // 位置权限
  onLocationAuth() {
    wx.openSetting({
      success: (res) => {
        if (res.authSetting['scope.userLocation']) {
          wx.showToast({
            title: '位置权限已开启',
            icon: 'success'
          });
        }
        this.checkPermissions();
      }
    });
  },

  // 引导用户开启权限
  onOpenSetting() {
    wx.showModal({
      title: '提示',
      content: '请在设置中开启所需权限',
      confirmText: '去设置',
      success: (res) => {
        if (res.confirm) {
          wx.openSetting({});
        }
      }
    });
  }
});
