## 2026.12.20
### Added
- Horizontal swing modes in HVAC

## 2026.12.22
### Added
- Direct go2rtc camera support

======================================

Guide

======================================

1. Create a Home Assistant Text helper:
   Settings -> Devices & services -> Helpers -> Create helper -> Text

   	Name: go2rtc URL

   	Icon: mdi:video-wireless

   	Maximum length: 255

   	[Create]

   	=> After creating, input value: http://your-go2rtc-server-IP-address:1984

3. In the HA-Fusion camera item's settings:
 
   	choose Camera source = go2rtc

   	enter the stream name exactly as configured in go2rtc (for example: MyGarageCam)
