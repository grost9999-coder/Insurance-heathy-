Pod::Spec.new do |s|
  s.name = 'PolicyVision'
  s.version = '1.0.0'
  s.summary = 'On-device Traditional Chinese document recognition'
  s.license = { :type => 'MIT' }
  s.homepage = 'https://github.com/grost9999-coder/Insurance-heathy-'
  s.author = 'Policy Checkup'
  s.source = { :git => 'https://github.com/grost9999-coder/Insurance-heathy-.git', :tag => s.version.to_s }
  s.source_files = 'ios/Sources/**/*.{swift,h,m}'
  s.ios.deployment_target = '13.0'
  s.swift_version = '5.1'
  s.dependency 'Capacitor', '~> 6.0'
  s.frameworks = 'Vision', 'UIKit', 'PDFKit', 'ImageIO', 'CoreImage', 'AuthenticationServices'
end
